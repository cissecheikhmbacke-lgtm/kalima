/*
  sheetTiming.ts: the pace of a teacher writing at the kitchen table. Neither fast nor slow.

  - About 9 characters per second by default (the student can pick 6, 9 or 14), each
    character ±20 % so the writing never looks mechanical. The variation is seeded by the
    text, so the same sheet always replays the same way (and tests are deterministic).
  - A 120 ms pause after "=", "→" and at the end of a term (before "+", "−", "=", …).
  - 500 ms between two written lines (150 ms when a long line continues on the next rule).
  - Annotations (circle, strike, check, gap) are drawn in 600 ms each, right after the line
    they belong to. In step feedback the student's lines are already there, so the marks
    simply follow one another in line order.

  Pure functions: Sheet.tsx turns this schedule into Web Animations.
*/

export const PACE = {
  jitter: 0.2,
  symbolPause: 120,
  linePause: 500,
  /** When a long line continues on the next rule: just the time to move the pen back. */
  wrapPause: 150,
  markMs: 600,
  markGap: 150,
  /** Delay before the first written line. */
  start: 150,
  /** Delay before the first mark when the student's lines appear at once. */
  feedbackStart: 200,
} as const;

/** Characters the pen stops after. */
const PAUSE_AFTER = new Set(['=', '→', '⇒', '⇔']);
/** Characters that start a new term or a new side: the character before them ends a term. */
const TERM_BREAK = new Set(['+', '−', '=', '→', '⇒', '⇔', '<', '>', '≤', '≥', '≠', '≈', '±']);
const OPENERS = new Set(['(', '[', '{']);
const SPACE = /\s/;

export type LineInput = {
  /** Exactly the text shown on the line (one entry per code point is scheduled). */
  text: string;
  /** Student lines appear at once: they wrote them. */
  student: boolean;
  /** How many annotations are drawn after this line. */
  marks: number;
  /** The next line is the rest of this one (a long line wrapped onto the next rule):
   *  the pen moves on without the pause between lines. */
  joinNext?: boolean;
};

export type LineTiming = {
  /** When the line starts, in ms from the start of the sheet. */
  start: number;
  /** How long the line takes to write, pauses included (0 for student lines). */
  dur: number;
  /** For each code point: when the pen starts it and when it is done, from the line start. */
  starts: number[];
  ends: number[];
  /** Start of each annotation drawn after this line, in ms from the start of the sheet. */
  marks: number[];
};

export type SheetTiming = { lines: LineTiming[]; total: number };

/** Should the pen pause after character k? */
export function pauseAfter(chars: string[], k: number): boolean {
  const ch = chars[k];
  if (ch === undefined || SPACE.test(ch)) return false;
  if (PAUSE_AFTER.has(ch)) return true;
  if (TERM_BREAK.has(ch) || ch === '-' || OPENERS.has(ch)) return false;
  let j = k + 1;
  while (j < chars.length && SPACE.test(chars[j])) j++;
  if (j >= chars.length) return false;
  const next = chars[j];
  if (TERM_BREAK.has(next)) return true;
  // An ASCII minus is an operator only when spaced ("x - 1"), not in "counter-example".
  return next === '-' && (j > k + 1 || SPACE.test(chars[j + 1] ?? ''));
}

/** FNV-1a: a small stable seed from the sheet's text. */
export function hashText(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a tiny seeded random generator in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function scheduleSheet(
  lines: LineInput[],
  charsPerSecond: number,
  seed = hashText(lines.map((l) => l.text).join('\n')),
): SheetTiming {
  const rand = seededRandom(seed);
  const perChar = 1000 / charsPerSecond;
  const feedback = lines.length > 0 && lines.every((l) => l.student);
  let t = feedback ? PACE.feedbackStart : PACE.start;
  const out: LineTiming[] = [];

  lines.forEach((l, i) => {
    const starts: number[] = [];
    const ends: number[] = [];
    let c = 0;
    if (!l.student) {
      const chars = Array.from(l.text);
      chars.forEach((_, k) => {
        starts.push(c);
        c += perChar * (1 + (rand() * 2 - 1) * PACE.jitter);
        ends.push(c);
        if (k < chars.length - 1 && pauseAfter(chars, k)) c += PACE.symbolPause;
      });
    }
    const line: LineTiming = { start: l.student ? 0 : t, dur: c, starts, ends, marks: [] };
    if (!l.student) t += c;
    for (let m = 0; m < l.marks; m++) {
      t += PACE.markGap;
      line.marks.push(t);
      t += PACE.markMs;
    }
    if (!l.student && i < lines.length - 1) t += l.joinNext ? PACE.wrapPause : PACE.linePause;
    out.push(line);
  });

  return { lines: out, total: t };
}
