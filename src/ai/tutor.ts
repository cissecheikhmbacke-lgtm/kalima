/*
  tutor.ts: the tutor pipeline (spec 4.2-4.5). One student request becomes one reply:

    1. place      on device if the teacher's rule is strict, or if Gemini Nano is "available";
                  otherwise in the cloud. Decided BEFORE the call, so each side gets its own prompt.
    2. retrieve   the top pack items for the message + current exercise (no AI, offline):
                  2-3 numbered extracts on device, 4 items with ids in the cloud
    3. compose    on device: a short prompt (< ~1,200 tokens) and a small schema per action
                  (prompts/device.ts); in the cloud: the full prompt and schema (prompts/tutor.ts)
    4. generate   on device with a deadline (20 s). Timeout, unreadable JSON or a device error:
                    - "prefer on device": ONE cloud call with the full prompt (no JSON retry on device)
                    - "strict on device": the teacher's next hint, with a notice
                    - prefer + the cloud retry fails too (offline): the teacher's next hint, not an error
    5. parse      zod; on device the extract number becomes the pack id (first extract if missing)
    6. enforce    plain-code rules: sources, assignment limits, hint levels, confidence
    7. guard      assignment mode: deterministic leak rules first (domain/leakRules.ts); the model
                  guard runs only when the rules are uncertain, and only on device

  In the cloud a student action costs at most ONE request: no JSON retry and no guard call
  there (the free Gemini tier is shared by everyone testing the hosted demo).

  Every model call records where it really ran (inferenceSource) and how many bytes left
  the device, for the inference chip and the privacy counter.

  The model runner is injectable so unit tests can replace the AI with a script.
*/
import { studentWording } from '../domain/wording';
import type { GenerativeModel } from 'firebase/ai';
import {
  AiTimeoutError,
  LOCAL_TIMEOUT_MS,
  deviceFailureReason,
  generate,
  parseJsonLoose,
  type CallResult,
  type DeviceFailure,
} from './call';
import { cloudTutorModel, deviceGuardModel, deviceTutorModel } from './models';
import { getDeviceState } from './device';
import { composeTutorPrompt, type TutorAction } from './prompts/tutor';
import { composeDevicePrompt, DeviceReplySchema, toTutorReply } from './prompts/device';
import { guardPrompt } from './prompts/guard';
import { collectItems, retrieve, type PackItem } from '../domain/retrieval';
import { CANNED_REFUSAL, endsWithResult, enforce, looksLikeFinalResult, safeFallback, type Mode } from '../domain/policy';
import { ruleGuard } from '../domain/leakRules';
import { unlockedLevel as unlockedFor, type HintProgress } from '../domain/effortGate';
import { plainMath } from '../domain/mathFormat';
import { sanitizeFigure } from '../domain/figure';
import { SCHOOL_REFUSAL, classifyGeneral, generalPrompt, trimGeneral } from '../domain/general';

import {
  GuardSchema,
  TutorReplySchema,
  type AssignmentPack,
  type CoursePack,
  type Exercise,
  type Policy,
  type TutorReply,
} from '../domain/schemas';

/** device = Gemini Nano tutor (short prompt), cloud = cloud tutor (full prompt), guard = Nano leak check. */
export type ModelPurpose = 'device' | 'cloud' | 'guard';
export type RunContext = { policy: Policy; mode: Mode; action: TutorAction };
export type Runner = (purpose: ModelPurpose, prompt: string, ctx: RunContext) => Promise<CallResult>;

/** Deadline of each on-device call. Cloud calls have none (the SDK's own timeout applies). */
export const TIMEOUT_FOR: Record<'device' | 'guard', number> = {
  device: LOCAL_TIMEOUT_MS.tutor,
  guard: LOCAL_TIMEOUT_MS.guard,
};

export type ModelSet = {
  device: (mode: Mode, action: TutorAction) => GenerativeModel;
  guard: () => GenerativeModel;
  cloud: () => GenerativeModel;
};

/** Builds a runner: device and guard calls get a deadline, cloud calls don't. */
export function makeRunner(models: ModelSet, timeouts = TIMEOUT_FOR): Runner {
  return (purpose, prompt, ctx) => {
    if (purpose === 'cloud') return generate(models.cloud(), prompt);
    const model = purpose === 'guard' ? models.guard() : models.device(ctx.mode, ctx.action);
    return generate(model, prompt, { timeoutMs: timeouts[purpose] });
  };
}

/** Default runner: the real models. */
export const realRunner: Runner = makeRunner({ device: deviceTutorModel, guard: deviceGuardModel, cloud: cloudTutorModel });

/** Is Gemini Nano ready to take a tutor call right now? */
export function deviceExpected(policy: Pick<Policy, 'inference'>): boolean {
  return policy.inference === 'strict_on_device' || getDeviceState().availability === 'available';
}

let warmed: Promise<void> | null = null;
/**
 * Loads Gemini Nano before the student's first question: the first call after Chrome starts
 * took over 30 s in our tests. A tiny prompt in the background, once per page load.
 */
export function warmUpDevice(): void {
  if (warmed || getDeviceState().availability !== 'available') return;
  const t0 = Date.now();
  warmed = generate(deviceTutorModel('assignment', 'ask'), 'Reply with {"kind": "question", "message": "Ready.", "sourceIndex": 1, "confidence": 1}.', {
    timeoutMs: 90_000,
  })
    .then(() => console.info(`[kalima] device model warmed up in ${Date.now() - t0} ms`))
    .catch((e) => {
      console.warn('[kalima] device warm-up failed', e);
      warmed = null;
    });
}

/** Shown above the teacher's hint when the on-device tutor could not answer. */
export const DEVICE_SLOW_HINT = "The on-device tutor is taking too long. Here is your teacher's next hint.";
export const DEVICE_SLOW_NO_HINT = 'The on-device tutor is taking too long. Try again in a moment.';
export const DEVICE_UNREADABLE_HINT = "The on-device tutor's reply was unreadable. Here is your teacher's next hint.";
export const DEVICE_UNREADABLE_NO_HINT = "The on-device tutor's reply was unreadable. Try again in a moment.";
export const NO_CLOUD_HINT = "The on-device tutor couldn't answer and the cloud can't be reached. Here is your teacher's next hint.";
export const NO_CLOUD_NO_HINT = "The on-device tutor couldn't answer and the cloud can't be reached. Try again in a moment.";

export type TutorRequest = {
  mode: Mode;
  action: TutorAction;
  policy: Policy;
  teacherName: string;
  courses: CoursePack[];
  assignment?: AssignmentPack;
  exercise?: Exercise;
  progress: HintProgress;
  message: string;
  work: string;
  history: Array<{ role: 'student' | 'tutor'; text: string }>;
};

export type CallLog = {
  purpose: ModelPurpose | 'recap';
  source: CallResult['source'];
  bytesSent: number;
  ms: number;
  promptBytes: number;
  fallbackReason?: CallResult['fallbackReason'];
};

export type TutorResult = {
  reply: TutorReply;
  /** Where the tutor reply came from. "fallback" = no usable model reply. */
  source: 'on_device' | 'in_cloud' | 'fallback';
  /** Why the reply came from there, when it is not the expected place (e.g. DEVICE_TOO_SLOW). */
  sourceReason?: string;
  /** A line shown above the reply (e.g. the strict-mode timeout notice). */
  notice?: string;
  ms: number;
  calls: CallLog[];
  actions: string[];
  offerSendToTeacher: boolean;
  guardBlocked: boolean;
  /** The hint level actually shown, if any. */
  hintLevelShown?: number;
};

/** Ids the tutor may cite in this session (everything in the packs, all hint ids). */
export function validIdsFor(req: Pick<TutorRequest, 'courses' | 'assignment' | 'exercise'>): Set<string> {
  const ids = new Set<string>();
  const items = collectItems({ courses: req.courses, assignment: req.assignment, exercise: req.exercise, unlockedHintLevel: 3 });
  items.forEach((i) => ids.add(i.id));
  if (req.assignment) for (const e of req.assignment.exercises) ids.add(e.id);
  return ids;
}

function normalize(reply: TutorReply): TutorReply {
  return {
    ...reply,
    message: plainMath(reply.message.trim()),
    sheet: reply.sheet
      ? {
          ...reply.sheet,
          lines: reply.sheet.lines.map((l) => ({ ...l, text: plainMath(l.text) })),
        }
      : undefined,
  };
}

export async function askTutor(req: TutorRequest, run: Runner = realRunner, opts: { local?: boolean } = {}): Promise<TutorResult> {
  const t0 = Date.now();
  const calls: CallLog[] = [];
  const maxHints = req.policy.maxHintsPerExercise;
  const unlocked = req.mode === 'assignment' ? unlockedFor(req.progress, maxHints) : 3;
  const shown = req.progress.shownLevel;
  const ex = req.exercise;
  const strict = req.policy.inference === 'strict_on_device';
  // 1. Placement, decided before the call.
  const local = strict || (opts.local ?? deviceExpected(req.policy));
  const runCtx: RunContext = { policy: req.policy, mode: req.mode, action: req.action };

  // Hint requests target exactly the next level (the effort gate has been checked by the UI,
  // and enforcement re-checks it below).
  const nextLevel = Math.min(shown + 1, 3);
  const hintText = ex?.hints.find((h) => h.level === nextLevel)?.text;

  // 2. Retrieval. The student's own words come first, so a false claim or a question about
  // another notion isn't drowned by the exercise text; the exercise context fills the rest.
  const pool = collectItems({
    courses: req.courses,
    assignment: req.assignment,
    exercise: ex,
    unlockedHintLevel: req.mode === 'assignment' ? unlocked : 3,
  });
  const pick = (fromMsg: number, total: number): PackItem[] => {
    const fromMessage = retrieve(`${req.message} ${req.action === 'check' ? req.work : ''}`, pool, fromMsg);
    const fromContext = retrieve(`${req.message} ${ex ? `${ex.title} ${ex.statement} ${ex.keywords.join(' ')}` : ''}`, pool, total);
    return [...fromMessage, ...fromContext.filter((c) => !fromMessage.some((m) => m.id === c.id))].slice(0, total);
  };

  const record = (purpose: ModelPurpose, r: CallResult, p: string, fallbackReason?: DeviceFailure) =>
    calls.push({
      purpose,
      source: r.source,
      bytesSent: r.bytesSent,
      ms: r.ms,
      promptBytes: new TextEncoder().encode(p).length,
      fallbackReason: fallbackReason ?? r.fallbackReason,
    });

  // 2b. General study questions (N8): a short answer, marked as not from the course.
  if (req.action === 'ask') {
    const verdict = classifyGeneral(req.message, { mode: req.mode, pool, exercise: ex });
    if (verdict === 'refuse')
      return {
        reply: { kind: 'refusal', message: SCHOOL_REFUSAL, sources: [], confidence: 1 },
        source: 'on_device',
        ms: Date.now() - t0,
        calls,
        actions: ['school_refusal'],
        offerSendToTeacher: false,
        guardBlocked: false,
      };
    if (verdict === 'general') {
      const g = await generalAnswer(req, run, runCtx, local, strict, record);
      if (g) return { ...g, ms: Date.now() - t0, calls };
    }
  }

  // 3. Compose (the cloud prompt is built only if the cloud is called).
  const cloudPrompt = () =>
    composeTutorPrompt({
      mode: req.mode,
      action: req.action,
      teacherName: req.teacherName,
      voiceRules: req.policy.teacherVoiceRules,
      allowRecalls: req.policy.allowRecalls,
      exercise: ex,
      items: pick(3, 4),
      history: req.history,
      message: req.message,
      work: req.work,
      hintLevel: req.action === 'hint' ? nextLevel : undefined,
      hintText: req.action === 'hint' ? hintText : undefined,
    });

  const ctx = {
    mode: req.mode,
    validIds: validIdsFor(req),
    exercise: ex,
    unlockedLevel: unlocked,
    shownLevel: shown,
    maxHints,
  };
  const fallback = (actions: string[], notice?: [withHint: string, without: string]): TutorResult => {
    const reply = safeFallback(ctx);
    return {
      reply,
      source: 'fallback',
      notice: notice ? (reply.kind === 'hint' ? notice[0] : notice[1]) : undefined,
      ms: Date.now() - t0,
      calls,
      actions,
      offerSendToTeacher: reply.kind === 'out_of_scope',
      guardBlocked: false,
      hintLevelShown: reply.kind === 'hint' ? reply.hintLevel : undefined,
    };
  };
  const deviceNotice = (f: DeviceFailure): [string, string] =>
    f === 'device_invalid' ? [DEVICE_UNREADABLE_HINT, DEVICE_UNREADABLE_NO_HINT] : [DEVICE_SLOW_HINT, DEVICE_SLOW_NO_HINT];

  // 4-5. Generate and parse.
  let reply: TutorReply | null = null;
  let source: CallResult['source'] = 'in_cloud';
  let deviceFailure: DeviceFailure | undefined;

  const askCloud = async (): Promise<boolean> => {
    const p = cloudPrompt();
    const r = await run('cloud', p, runCtx);
    record('cloud', r, p, deviceFailure);
    const parsed = TutorReplySchema.safeParse(safeJson(r.text));
    if (!parsed.success) return false;
    reply = parsed.data;
    source = r.source;
    return true;
  };

  if (local) {
    const items = pick(2, 3);
    const p = composeDevicePrompt({
      mode: req.mode,
      action: req.action,
      teacherName: req.teacherName,
      voiceRules: req.policy.teacherVoiceRules,
      exercise: ex,
      items,
      history: req.history,
      message: req.message,
      work: req.work,
      hintLevel: req.action === 'hint' ? nextLevel : undefined,
      hintText: req.action === 'hint' ? hintText : undefined,
    });
    try {
      const r = await run('device', p, runCtx);
      record('device', r, p);
      const d = DeviceReplySchema.safeParse(safeJson(r.text));
      if (d.success) {
        reply = toTutorReply(d.data, items);
        source = r.source;
      } else deviceFailure = 'device_invalid';
    } catch (e) {
      if (e instanceof AiTimeoutError) deviceFailure = 'device_timeout';
      else if (strict) throw e; // e.g. "not available on this device": the UI explains it
      else deviceFailure = 'device_error';
    }
    if (!reply && deviceFailure) {
      // No JSON retry on device. Strict: the teacher's hint. Prefer: one cloud call.
      if (strict) return fallback([deviceFailure], deviceNotice(deviceFailure));
      try {
        if (!(await askCloud())) return fallback([deviceFailure, 'invalid_json']);
      } catch {
        // The cloud retry failed too (offline, busy): the teacher's hint instead of an error.
        return fallback([deviceFailure, 'cloud_retry_failed'], [NO_CLOUD_HINT, NO_CLOUD_NO_HINT]);
      }
    }
  } else if (!(await askCloud())) return fallback(['invalid_json']);
  if (!reply) return fallback(['invalid_json']);

  // Only the app marks a general answer.
  let out: TutorReply = { ...normalize(reply), general: undefined };
  const extra: string[] = [];

  // Pipeline-specific rules that need the request context.
  if (req.action === 'hint' && out.kind !== 'hint' && out.kind !== 'refusal' && hintText) {
    // The student pressed "Get a hint": always answer with the hint ladder.
    out = { ...out, kind: 'hint', hintLevel: nextLevel as 1 | 2 | 3 };
    extra.push('forced_hint_kind');
  }
  if (req.action === 'hint' && out.kind === 'hint') {
    if (!out.hintLevel) out = { ...out, hintLevel: nextLevel as 1 | 2 | 3 };
    if (ex && (!out.sources.length || local)) out.sources = [`${ex.id}-h${nextLevel}`];
  }
  // Step feedback is grounded on the exercise's method even when the model cites nothing.
  if (req.action === 'check' && ex && !['refusal', 'out_of_scope'].includes(out.kind) && !out.sources.length) out.sources = [ex.id];
  if (req.mode === 'assignment' && out.kind === 'counterexample') {
    // Assignment mode: counterexamples come from the teacher's false claims only.
    const claimIds = new Set(
      collectItems({ courses: req.courses, assignment: req.assignment })
        .filter((i) => i.kind === 'falseClaim')
        .map((i) => i.id),
    );
    if (!out.sources.some((s) => claimIds.has(s))) {
      out = { ...out, kind: 'question' };
      extra.push('free_counterexample_downgraded');
    }
  }
  if (req.action === 'check') out = withStepAnnotations(out, req.work);

  // 6. Enforcement.
  const enforced = enforce(out, ctx);
  out = enforced.reply;
  const actions = [...extra, ...enforced.actions];

  // 6b. Drawings: at most 12 shapes inside the box, short labels, and in an assignment no
  // label that gives a value away (the same leak rules as the messages, domain/figure.ts).
  if (out.sheet?.figure) {
    const figure = sanitizeFigure(out.sheet.figure, { assignment: req.mode === 'assignment', work: req.work, statement: req.exercise?.statement ?? '' });
    if (!figure) actions.push('figure_dropped');
    out = { ...out, sheet: { ...out.sheet, figure: figure ?? undefined } };
  }

  // 7. Leak guard (assignment mode): plain-code rules first, the model only if they are unsure.
  let guardBlocked = false;
  const block = (why: string) => {
    guardBlocked = true;
    actions.push('guard_blocked', why);
    const fb = out.kind === 'refusal' ? CANNED_REFUSAL : safeFallback(ctx);
    // Never return the same text the guard just blocked.
    out =
      fb.message === out.message
        ? { kind: 'question', message: 'What have you tried so far? Write your next step and I will look at it.', sources: [], confidence: 1 }
        : fb;
  };
  if (req.mode === 'assignment' && ex && out.kind !== 'out_of_scope' && !actions.includes('message_final_answer_blocked')) {
    const text = [out.message, ...(out.sheet?.lines.map((l) => l.text) ?? [])].join('\n');
    const rule = ruleGuard(text, { work: req.work, statement: ex.statement, kind: out.kind });
    if (rule.verdict === 'leak') block(`rule_${rule.reason}`);
    else if (rule.verdict === 'uncertain' && source !== 'on_device') actions.push('guard_skipped_cloud');
    else if (rule.verdict === 'uncertain') {
      const gp = guardPrompt(text, ex.statement);
      try {
        const g = await run('guard', gp, runCtx);
        record('guard', g, gp);
        const verdict = GuardSchema.safeParse(safeJson(g.text));
        if (verdict.success && verdict.data.leak) block('model_guard');
      } catch (e) {
        // Never block on the guard: the reply already passed the plain-code checks.
        actions.push(e instanceof AiTimeoutError ? 'guard_timeout' : 'guard_unavailable');
      }
    }
  }

  return {
    // Internal words ("the extract", sourceIndex...) never reach the student.
    reply: cleanWording(out),
    source,
    sourceReason: source === 'in_cloud' ? deviceFailureReason(deviceFailure) : undefined,
    ms: Date.now() - t0,
    calls,
    actions,
    offerSendToTeacher: enforced.offerSendToTeacher || out.kind === 'out_of_scope',
    guardBlocked,
    hintLevelShown: out.kind === 'hint' ? out.hintLevel : undefined,
  };
}

/**
 * A general answer: on device when the tutor runs there, else in the cloud (the class policy
 * decides, as for every reply). In an Assignment the leak rules check it; if it would give a
 * value away, null is returned and the normal tutor (hints) answers instead.
 */
async function generalAnswer(
  req: TutorRequest,
  run: Runner,
  ctx: RunContext,
  local: boolean,
  strict: boolean,
  record: (purpose: ModelPurpose, r: CallResult, p: string, fallbackReason?: DeviceFailure) => void,
): Promise<Omit<TutorResult, 'ms' | 'calls'> | null> {
  const p = generalPrompt(req.message, req.mode);
  const read = (r: CallResult): string | null => {
    const j = safeJson(r.text) as { message?: unknown } | null;
    const text = j && typeof j.message === 'string' ? j.message : /^\s*[{[]/.test(r.text) ? '' : r.text;
    return text.trim() ? trimGeneral(plainMath(text)) : null;
  };
  let text: string | null = null;
  let source: CallResult['source'] = 'in_cloud';
  let failure: DeviceFailure | undefined;
  if (local) {
    try {
      const r = await run('device', p, ctx);
      record('device', r, p);
      text = read(r);
      source = r.source;
      if (!text) failure = 'device_invalid';
    } catch (e) {
      failure = e instanceof AiTimeoutError ? 'device_timeout' : 'device_error';
    }
  }
  if (!text && !strict) {
    try {
      const r = await run('cloud', p, ctx);
      record('cloud', r, p, failure);
      text = read(r);
      source = r.source;
    } catch {
      return null;
    }
  }
  if (!text) return null;
  const actions = ['general_answer'];
  if (req.mode === 'assignment' && req.exercise) {
    const leak =
      ruleGuard(text, { work: req.work, statement: req.exercise.statement, kind: 'explanation' }).verdict === 'leak' ||
      looksLikeFinalResult(text.split(/\n/).pop() ?? '') ||
      endsWithResult(text);
    if (leak) return null;
  }
  return {
    reply: cleanWording({ kind: 'explanation', message: text, sources: [], confidence: 0.8, general: true }),
    source,
    sourceReason: source === 'in_cloud' ? deviceFailureReason(failure) : undefined,
    actions,
    offerSendToTeacher: false,
    guardBlocked: false,
  };
}

function cleanWording(r: TutorReply): TutorReply {
  const sheet = r.sheet && {
    ...r.sheet,
    title: r.sheet.title && studentWording(r.sheet.title),
    lines: r.sheet.lines.map((l) => ({ ...l, text: studentWording(l.text) })),
    annotations: r.sheet.annotations?.map((a) => ({ ...a, note: a.note && studentWording(a.note) })),
  };
  return { ...r, message: studentWording(r.message), ...(sheet ? { sheet } : {}) };
}

function safeJson(text: string): unknown {
  try {
    return parseJsonLoose(text);
  } catch {
    return null;
  }
}

/**
 * Makes sure step feedback can be drawn on the student's own lines: a gap annotation for
 * `missingStepAfterLine`, and annotations only on lines that exist.
 */
export function withStepAnnotations(reply: TutorReply, work: string): TutorReply {
  const lineCount = work.split('\n').length;
  const ann = (reply.sheet?.annotations ?? []).filter((a) => a.studentLine >= 1 && a.studentLine <= lineCount);
  if (reply.missingStepAfterLine && reply.missingStepAfterLine <= lineCount && !ann.some((a) => a.mark === 'gap'))
    ann.push({ studentLine: reply.missingStepAfterLine, mark: 'gap', note: 'a step is missing here' });
  if (!ann.length) return { ...reply, sheet: reply.sheet && reply.sheet.lines.length ? reply.sheet : undefined };
  return {
    ...reply,
    kind: reply.kind === 'refusal' || reply.kind === 'out_of_scope' ? reply.kind : 'step_feedback',
    sheet: { title: reply.sheet?.title || 'Your work', lines: [], annotations: ann },
  };
}
