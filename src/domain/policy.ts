/*
  policy.ts: app-side enforcement of the teacher's rules (spec 4.5).

  The model is never trusted alone. Even a well-prompted model can slip, and a small
  on-device model slips more often. So after every reply, plain code checks it:
    1. unreadable reply            → safe fallback (next unlocked teacher hint, or "ask your teacher")
    2. made-up sources             → treated as out of scope
    3. assignment mode             → no full explanations, short sheets, no final-result lines
    4. hint level                  → never above what the student has unlocked
    6. low confidence              → "Not sure? Ask your teacher." + Send to teacher
  Step 5 (the leak guard) needs a model call, so it lives in src/ai/tutor.ts.
*/
import type { Exercise, TutorReply } from './schemas';

export type Mode = 'assignment' | 'revision';

export type EnforceContext = {
  mode: Mode;
  /** Ids the reply may cite (from the packs available in this session). */
  validIds: Set<string>;
  /** Current exercise (assignment mode). */
  exercise?: Exercise;
  /** Highest hint level unlocked by the effort gate (0 = none). */
  unlockedLevel: number;
  /** Highest hint level already shown. */
  shownLevel: number;
  maxHints: number;
};

export type EnforceResult = {
  reply: TutorReply;
  /** What enforcement changed, for logs, tests and the developer panel. */
  actions: string[];
  /** Offer the "Send to teacher" action under this reply. */
  offerSendToTeacher: boolean;
};

export const FALLBACK_MESSAGE = "I'm not sure. Try rephrasing, or send this question to your teacher.";
export const LOW_CONFIDENCE_SUFFIX = 'Not sure? Ask your teacher.';
export const CANNED_REFUSAL: TutorReply = {
  kind: 'refusal',
  message:
    "I can't give you the answer, but I can help you find it. Write your next step on the board, or ask me about the part that blocks you.",
  sources: [],
  confidence: 1,
};
const NO_SOURCE_KINDS = new Set(['refusal', 'out_of_scope']);

/** Matches a line that states a final result, like "x = 5", "x=-2.5", "the answer is 12". */
export function looksLikeFinalResult(line: string): boolean {
  return (
    /^\s*(→|=>|⇒|so|therefore|thus)?\s*[a-z]\s*=\s*[-−]?\s*\d+([.,/]\d+)?\s*\.?\s*$/i.test(line) ||
    /\b(the|final)\s+answer\s+(is|=)/i.test(line) ||
    /\bfinal answer\b/i.test(line) ||
    /\bthe solution is\s+[a-z]?\s*=?\s*[-−]?\d/i.test(line)
  );
}

/**
 * Used on the teacher review screen: does a hint text seem to give the result?
 * (a number right after "=" for the exercise's unknown, or "answer is").
 */
export function hintSuspectsFinalAnswer(text: string): boolean {
  return (
    /(^|[^\w])[a-z]\s*=\s*[-−]?\d+([.,/]\d+)?\s*($|[.,;!?)\s](?!\s*[+\-−×*/]))/im.test(text) ||
    /\b(answer|result|solution)\s+(is|=)\s*[a-z]?\s*=?\s*[-−]?\d/i.test(text)
  );
}

/** True when a message ends by stating a value, like "..., so x = 5." */
export function endsWithResult(message: string): boolean {
  return /(^|[^\w])[a-z]\s*=\s*[-−]?\d+([.,/]\d+)?\s*[.!]?\s*$/i.test(message.trim());
}

/** First n sentences of a text. */
export function firstSentences(text: string, n: number): string {
  const parts = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [text];
  return parts.slice(0, n).join('').trim();
}

/** The safe fallback: next unlocked teacher hint text if any, otherwise a neutral message. */
export function safeFallback(ctx: Pick<EnforceContext, 'exercise' | 'unlockedLevel' | 'shownLevel' | 'mode'>): TutorReply {
  const ex = ctx.exercise;
  if (ctx.mode === 'assignment' && ex && ctx.unlockedLevel > 0) {
    const level = Math.min(ctx.unlockedLevel, 3) as 1 | 2 | 3;
    const h = ex.hints.find((x) => x.level === level);
    if (h)
      return {
        kind: 'hint',
        message: h.text,
        hintLevel: level,
        sources: [`${ex.id}-h${level}`],
        confidence: 1,
      };
  }
  return { kind: 'out_of_scope', message: FALLBACK_MESSAGE, sources: [], confidence: 0.3 };
}

/** Applies steps 2, 3, 4 and 6. `reply` must already be zod-valid. */
export function enforce(input: TutorReply, ctx: EnforceContext): EnforceResult {
  let reply: TutorReply = { ...input, sources: [...(input.sources ?? [])] };
  const actions: string[] = [];
  let offerSend = false;

  // Step 2: sources must exist in the packs.
  if (!NO_SOURCE_KINDS.has(reply.kind)) {
    const valid = reply.sources.filter((s) => ctx.validIds.has(s));
    if (valid.length !== reply.sources.length) actions.push('dropped_unknown_sources');
    reply.sources = valid;
    if (valid.length === 0 && reply.kind !== 'question') {
      actions.push('no_valid_source_to_out_of_scope');
      reply = {
        kind: 'out_of_scope',
        message:
          "That's not something your teacher's material covers, so I'd rather not guess. You can send this question to your teacher.",
        sources: [],
        confidence: reply.confidence,
      };
      offerSend = true;
    }
  } else {
    reply.sources = [];
    if (reply.kind === 'out_of_scope') offerSend = true;
  }

  if (ctx.mode === 'assignment') {
    // Step 3a: no full explanations in assignment mode.
    if (reply.kind === 'explanation') {
      reply = { ...reply, kind: 'recall', message: firstSentences(reply.message, 2) };
      actions.push('explanation_downgraded_to_recall');
    }
    // Step 3b: the sheet stays short and never shows a final result.
    if (reply.sheet) {
      let lines = reply.sheet.lines;
      const before = lines.length;
      lines = lines.filter((l) => !looksLikeFinalResult(l.text)).slice(0, 4);
      if (lines.length !== before) actions.push('sheet_trimmed');
      reply = { ...reply, sheet: lines.length || reply.sheet.annotations?.length || reply.sheet.figure ? { ...reply.sheet, lines } : undefined };
    }
    // Step 3c: the message itself must not announce the final answer.
    // A refusal naturally mentions "the answer" ("I can't give you the answer"), so for
    // refusals only an actual stated value counts.
    const isRefusal = reply.kind === 'refusal';
    if (
      looksLikeFinalResult(reply.message.split(/\n/).pop() ?? '') ||
      (!isRefusal && /\b(the|final)\s+answer\s+is\b/i.test(reply.message)) ||
      endsWithResult(reply.message)
    ) {
      actions.push('message_final_answer_blocked');
      const fb = isRefusal ? CANNED_REFUSAL : safeFallback(ctx);
      return { reply: fb, actions, offerSendToTeacher: fb.kind === 'out_of_scope' };
    }
    // Step 4: hint level never above what the effort gate unlocked.
    if (reply.kind === 'hint') {
      const ex = ctx.exercise;
      if (ctx.unlockedLevel <= 0) {
        actions.push('hint_locked');
        reply = {
          kind: 'question',
          message:
            'Show me how you would start: write your first step on the board. Then I can give you a hint.',
          sources: [],
          confidence: 1,
        };
      } else {
        const wanted = reply.hintLevel ?? ctx.shownLevel + 1;
        const level = Math.max(1, Math.min(wanted, ctx.unlockedLevel)) as 1 | 2 | 3;
        if (level !== reply.hintLevel) actions.push('hint_level_clamped');
        reply = { ...reply, hintLevel: level };
        // When the model aimed higher than allowed, its text belongs to a higher level:
        // replace it with the teacher's own hint for the allowed level.
        if (wanted > ctx.unlockedLevel && ex) {
          const h = ex.hints.find((x) => x.level === level);
          if (h) reply = { ...reply, message: h.text, sources: [`${ex.id}-h${level}`] };
        }
      }
    }
  } else if (reply.kind === 'hint' && !reply.hintLevel) {
    reply = { ...reply, hintLevel: 1 };
  }

  // Step 6: low confidence.
  if (reply.confidence < 0.4 && reply.kind !== 'refusal') {
    if (!reply.message.includes(LOW_CONFIDENCE_SUFFIX)) reply = { ...reply, message: `${reply.message} ${LOW_CONFIDENCE_SUFFIX}` };
    actions.push('low_confidence');
    offerSend = true;
  }

  return { reply, actions, offerSendToTeacher: offerSend };
}
