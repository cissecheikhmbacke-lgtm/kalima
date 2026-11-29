/*
  tutor.ts: the tutor pipeline (spec 4.2-4.5). One student request becomes one reply:

    1. retrieve   the top 4 pack items for the message + current exercise (no AI, offline)
    2. compose    one single-turn prompt (rules, teacher voice, items, last exchanges, work)
    3. generate   on device first (policy decides PREFER_ON_DEVICE or ONLY_ON_DEVICE)
    4. parse      JSON validated with zod; on device, one "fix your JSON" retry; else a safe fallback
    5. enforce    plain-code rules: sources, assignment limits, hint levels, confidence
    6. guard      assignment mode, ON DEVICE only: a second tiny call asks "did this leak the answer?"

  In the cloud a student action costs exactly ONE request: the cloud model is held to the JSON
  Schema by the API (no fix retry needed), and the extra guard call is skipped because the
  hosted demo runs on the free Gemini tier, where every extra request brings "The cloud is
  busy" closer for everyone. The plain-code enforcement (step 5) still runs on every reply.

  Every model call records where it really ran (inferenceSource) and how many bytes left
  the device, for the inference chip and the privacy counter.

  The model runner is injectable so unit tests can replace the AI with a script.
*/
import { generate, parseJsonLoose, type CallResult } from './call';
import { guardModel, tutorModel } from './models';
import { composeTutorPrompt, fixJsonPrompt, type TutorAction } from './prompts/tutor';
import { guardPrompt } from './prompts/guard';
import { collectItems, retrieve } from '../domain/retrieval';
import { enforce, safeFallback, type Mode } from '../domain/policy';
import { unlockedLevel as unlockedFor, type HintProgress } from '../domain/effortGate';
import { plainMath } from '../domain/mathFormat';
import {
  GuardSchema,
  TutorReplySchema,
  type AssignmentPack,
  type CoursePack,
  type Exercise,
  type Policy,
  type TutorReply,
} from '../domain/schemas';

export type ModelPurpose = 'tutor' | 'fix' | 'guard';
export type Runner = (purpose: ModelPurpose, prompt: string, policy: Policy) => Promise<CallResult>;

/** Default runner: the real hybrid models. */
export const realRunner: Runner = (purpose, prompt, policy) =>
  generate(purpose === 'guard' ? guardModel(policy) : tutorModel(policy), prompt);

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

export type CallLog = { purpose: ModelPurpose; source: CallResult['source']; bytesSent: number; ms: number; promptBytes: number };

export type TutorResult = {
  reply: TutorReply;
  /** Where the tutor reply came from. "fallback" = no usable model reply. */
  source: 'on_device' | 'in_cloud' | 'fallback';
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

export async function askTutor(req: TutorRequest, run: Runner = realRunner): Promise<TutorResult> {
  const t0 = Date.now();
  const calls: CallLog[] = [];
  const maxHints = req.policy.maxHintsPerExercise;
  const unlocked = req.mode === 'assignment' ? unlockedFor(req.progress, maxHints) : 3;
  const shown = req.progress.shownLevel;
  const ex = req.exercise;

  // Hint requests target exactly the next level (the effort gate has been checked by the UI,
  // and enforcement re-checks it below).
  const nextLevel = Math.min(shown + 1, 3);
  const hintText = ex?.hints.find((h) => h.level === nextLevel)?.text;

  // 1. Retrieval. The student's own words come first (up to 3 items), so a false claim or a
  // question about another notion isn't drowned by the exercise text; the exercise context
  // fills the remaining slots.
  const pool = collectItems({
    courses: req.courses,
    assignment: req.assignment,
    exercise: ex,
    unlockedHintLevel: req.mode === 'assignment' ? unlocked : 3,
  });
  const fromMessage = retrieve(`${req.message} ${req.action === 'check' ? req.work : ''}`, pool, 3);
  const fromContext = retrieve(
    `${req.message} ${ex ? `${ex.title} ${ex.statement} ${ex.keywords.join(' ')}` : ''}`,
    pool,
    4,
  );
  const items = [...fromMessage, ...fromContext.filter((c) => !fromMessage.some((m) => m.id === c.id))].slice(0, 4);

  // 2. Compose.
  const prompt = composeTutorPrompt({
    mode: req.mode,
    action: req.action,
    teacherName: req.teacherName,
    voiceRules: req.policy.teacherVoiceRules,
    allowRecalls: req.policy.allowRecalls,
    exercise: ex,
    items,
    history: req.history,
    message: req.message,
    work: req.work,
    hintLevel: req.action === 'hint' ? nextLevel : undefined,
    hintText: req.action === 'hint' ? hintText : undefined,
  });

  const record = (purpose: ModelPurpose, r: CallResult, p: string) =>
    calls.push({ purpose, source: r.source, bytesSent: r.bytesSent, ms: r.ms, promptBytes: new TextEncoder().encode(p).length });

  const ctx = {
    mode: req.mode,
    validIds: validIdsFor(req),
    exercise: ex,
    unlockedLevel: unlocked,
    shownLevel: shown,
    maxHints,
  };
  const fallback = (actions: string[]): TutorResult => {
    const reply = safeFallback(ctx);
    return {
      reply,
      source: 'fallback',
      ms: Date.now() - t0,
      calls,
      actions,
      offerSendToTeacher: reply.kind === 'out_of_scope',
      guardBlocked: false,
      hintLevelShown: reply.kind === 'hint' ? reply.hintLevel : undefined,
    };
  };

  // 3-4. Generate and parse, with one retry.
  // Errors (device unavailable in strict mode, offline without a device model, quota) go to
  // the caller, which shows a short human message.
  const first = await run('tutor', prompt, req.policy);
  record('tutor', first, prompt);
  let parsed = TutorReplySchema.safeParse(safeJson(first.text));
  let source = first.source;
  if (!parsed.success && first.source === 'on_device') {
    try {
      const fixPrompt = fixJsonPrompt(first.text);
      const second = await run('fix', fixPrompt, req.policy);
      record('fix', second, fixPrompt);
      parsed = TutorReplySchema.safeParse(safeJson(second.text));
      source = second.source;
    } catch {
      /* fall through */
    }
  }
  if (!parsed.success) return fallback(['invalid_json']);

  let reply = normalize(parsed.data);
  const extra: string[] = [];

  // Pipeline-specific rules that need the request context.
  if (req.action === 'hint' && reply.kind !== 'hint' && reply.kind !== 'refusal' && hintText) {
    // The student pressed "Get a hint": always answer with the hint ladder.
    reply = { ...reply, kind: 'hint', hintLevel: nextLevel as 1 | 2 | 3 };
    extra.push('forced_hint_kind');
  }
  if (req.action === 'hint' && reply.kind === 'hint' && ex && !reply.sources.length) reply.sources = [`${ex.id}-h${nextLevel}`];
  // Step feedback is grounded on the exercise's method even when the model cites nothing.
  if (req.action === 'check' && ex && !['refusal', 'out_of_scope'].includes(reply.kind) && !reply.sources.length)
    reply.sources = [ex.id];
  if (req.mode === 'assignment' && reply.kind === 'counterexample') {
    // Assignment mode: counterexamples come from the teacher's false claims only.
    const claimIds = new Set(
      collectItems({ courses: req.courses, assignment: req.assignment })
        .filter((i) => i.kind === 'falseClaim')
        .map((i) => i.id),
    );
    if (!reply.sources.some((s) => claimIds.has(s))) {
      reply = { ...reply, kind: 'question' };
      extra.push('free_counterexample_downgraded');
    }
  }
  if (req.action === 'check') reply = withStepAnnotations(reply, req.work);

  // 5. Enforcement.
  const enforced = enforce(reply, ctx);
  reply = enforced.reply;
  const actions = [...extra, ...enforced.actions];
  if (actions.includes('message_final_answer_blocked')) source = first.source;

  // 6. Leak guard (assignment mode, on device only, skipped for harmless kinds).
  let guardBlocked = false;
  const needsGuard = req.mode === 'assignment' && ex && !['refusal', 'question', 'out_of_scope'].includes(reply.kind);
  if (needsGuard && first.source !== 'on_device') actions.push('guard_skipped_cloud');
  if (needsGuard && ex && first.source === 'on_device') {
    const text = [reply.message, ...(reply.sheet?.lines.map((l) => l.text) ?? [])].join('\n');
    const gp = guardPrompt(text, ex.statement);
    try {
      const g = await run('guard', gp, req.policy);
      record('guard', g, gp);
      const verdict = GuardSchema.safeParse(safeJson(g.text));
      if (verdict.success && verdict.data.leak) {
        guardBlocked = true;
        actions.push('guard_blocked');
        const fb = safeFallback(ctx);
        // Never return the same text the guard just blocked.
        reply = fb.message === reply.message ? { kind: 'question', message: 'What have you tried so far? Write your next step and I will look at it.', sources: [], confidence: 1 } : fb;
      }
    } catch {
      actions.push('guard_unavailable');
    }
  }

  return {
    reply,
    source,
    ms: Date.now() - t0,
    calls,
    actions,
    offerSendToTeacher: enforced.offerSendToTeacher || reply.kind === 'out_of_scope',
    guardBlocked,
    hintLevelShown: reply.kind === 'hint' ? reply.hintLevel : undefined,
  };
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
