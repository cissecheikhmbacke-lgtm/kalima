/*
  effortGate.ts: decides which hint levels a student has earned (spec 4.5 step 4).

  The idea, in teacher words: "try first, then ask". Level 1 unlocks after the student has
  written something real (12+ characters in the work box) or pressed "Check my work".
  Each next level needs a NEW attempt after the previous hint was shown. The teacher's
  maximum (1-3 hints per exercise) caps everything.
*/

export type HintProgress = {
  /** Highest hint level already shown for this exercise (0 = none). */
  shownLevel: number;
  /** True when the student made an attempt since the last hint (or since the start). */
  attemptedSinceLastHint: boolean;
  /** Work box content when the last hint was shown, to detect a new attempt. */
  workAtLastHint: string;
};

export const MIN_ATTEMPT_CHARS = 12;

export const initialProgress = (): HintProgress => ({
  shownLevel: 0,
  attemptedSinceLastHint: false,
  workAtLastHint: '',
});

/** Counts characters that aren't whitespace, so 12 spaces don't count as an attempt. */
function substance(s: string): number {
  return s.replace(/\s+/g, '').length;
}

/** Does the current work count as a new attempt since the last hint? */
export function isNewAttempt(work: string, p: HintProgress): boolean {
  if (substance(work) < MIN_ATTEMPT_CHARS) return false;
  if (p.shownLevel === 0) return true;
  // After a hint, any change to the work counts (fixing one digit is a real attempt).
  return diffChars(work.trim(), p.workAtLastHint.trim()) >= 1;
}

function diffChars(a: string, b: string): number {
  // Cheap distance: characters not shared at the same position.
  const n = Math.max(a.length, b.length);
  let d = 0;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) d++;
  return d;
}

/** Folds the current work box into the progress (call on every change). */
export function withWork(p: HintProgress, work: string): HintProgress {
  if (p.attemptedSinceLastHint) return p;
  return isNewAttempt(work, p) ? { ...p, attemptedSinceLastHint: true } : p;
}

/** "Check my work" always counts as an attempt (the student showed their work). */
export function withCheck(p: HintProgress, work: string): HintProgress {
  return substance(work) > 0 ? { ...p, attemptedSinceLastHint: true } : p;
}

/** Highest level the student may receive now. 0 = no hint yet. */
export function unlockedLevel(p: HintProgress, maxHints: number): number {
  const next = p.attemptedSinceLastHint ? p.shownLevel + 1 : p.shownLevel;
  return Math.min(maxHints, 3, next);
}

/** Can the student get a NEW hint right now? */
export function canGetHint(p: HintProgress, maxHints: number): boolean {
  return p.shownLevel < Math.min(maxHints, 3) && p.attemptedSinceLastHint;
}

/** Why the "Get a hint" button is disabled (shown as its tooltip). */
export function hintGateReason(p: HintProgress, maxHints: number): string | null {
  if (p.shownLevel >= Math.min(maxHints, 3)) return 'You have used all the hints for this exercise.';
  if (!p.attemptedSinceLastHint)
    return p.shownLevel === 0
      ? 'Write a first step in your work box, then you can ask for a hint.'
      : 'Try again with the last hint first: change your work, or press Check my work.';
  return null;
}

/** Records that a hint of `level` was shown. */
export function withHintShown(p: HintProgress, level: number, work: string): HintProgress {
  return {
    shownLevel: Math.max(p.shownLevel, level),
    attemptedSinceLastHint: false,
    workAtLastHint: work,
  };
}
