/*
  notebook.ts: the board as one notebook page (Journée Notebook, N1).

  The page is one sheet of ruled paper. Two things live on it:
    - rows in the flow: the student's typed lines (Kalam), older handwritten lines, and the
      tutor's drawings and blue lines. They sit on the rules one after the other;
    - free ink: the student's strokes, written anywhere with the Pen, stored as vectors in
      page pixels (y = 0 is the top of the paper, the first rule band is the header).

  How the two share the page: a row is never written over ink that was on the page before
  it. Each row starts on the first free rule under the ink written earlier (by time), so the
  student's ink and the tutor's lines alternate down the page like a teacher writing in the
  student's exercise book.

  "Check my work" needs lines, not strokes: strokes are grouped into lines by rule band
  (bandsOf). A band is one handwritten line; it is read in the cloud (a photo of the band) or
  typed by the student in Strict and offline, and its text is kept by band id.

  Everything here is pure, so it is unit-tested without a browser.
*/
import type { BoardEntry, BoardPage, InkStroke } from '../../data/db';

/** Height of one rule, in page pixels. Band 0 is the header row. */
export const ROW = 38;
/** A stroke may dip this far under its rule (descenders) and still belong to it. */
const DIP = 9;

export type Box = { top: number; bottom: number; left: number; right: number };

export function boxOf(pts: [number, number][]): Box {
  let top = Infinity;
  let bottom = -Infinity;
  let left = Infinity;
  let right = -Infinity;
  for (const [x, y] of pts) {
    if (y < top) top = y;
    if (y > bottom) bottom = y;
    if (x < left) left = x;
    if (x > right) right = x;
  }
  return { top, bottom, left, right };
}

/** Rule band (0 = header) that a y coordinate falls in. */
export const bandAt = (y: number) => Math.max(0, Math.floor(y / ROW));

/** The rule band a stroke is written on: the band of its bottom, allowing for descenders. */
export function strokeBand(s: InkStroke): number {
  const b = boxOf(s.pts);
  return bandAt(b.bottom - DIP);
}

/**
 * First free content row (0 = the rule under the header) under the ink written before `ts`.
 * Highlighter marks do not take space: they colour what is already there.
 */
export function inkEndRow(strokes: InkStroke[], beforeTs = Infinity): number {
  let end = 0;
  for (const s of strokes) {
    if (s.tool !== 'pen' || s.ts >= beforeTs || !s.pts.length) continue;
    // A stroke on band b uses content row b - 1, so the next free content row is b.
    end = Math.max(end, strokeBand(s));
  }
  return end;
}

export type Band = Box & { id: string; strokeIds: string[]; band: number; ts: number };

/**
 * The handwritten lines of a page: pen strokes grouped by the rule band they sit on. A tall
 * stroke (a fraction bar with its numerator, a big bracket) joins every band it covers
 * through its middle, so the bands it touches merge into one line.
 */
export function bandsOf(strokes: InkStroke[]): Band[] {
  const pen = strokes.filter((s) => s.tool === 'pen' && s.pts.length);
  if (!pen.length) return [];
  // Each stroke covers a range of bands: from the band of its upper quarter to its own band.
  const ranges = pen.map((s) => {
    const b = boxOf(s.pts);
    const lo = Math.min(strokeBand(s), bandAt(b.top + (b.bottom - b.top) * 0.35));
    return { s, b, lo, hi: strokeBand(s) };
  });
  ranges.sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  const groups: (typeof ranges)[] = [];
  let cur: typeof ranges = [];
  let hi = -1;
  for (const r of ranges) {
    if (cur.length && r.lo > hi) {
      groups.push(cur);
      cur = [];
      hi = -1;
    }
    cur.push(r);
    hi = Math.max(hi, r.hi);
  }
  if (cur.length) groups.push(cur);
  return groups.map((g) => {
    const ids = g.map((r) => r.s.id).sort();
    return {
      id: `band:${hash(ids.join(','))}`,
      strokeIds: ids,
      band: Math.max(...g.map((r) => r.hi)),
      ts: Math.min(...g.map((r) => r.s.ts)),
      top: Math.min(...g.map((r) => r.b.top)),
      bottom: Math.max(...g.map((r) => r.b.bottom)),
      left: Math.min(...g.map((r) => r.b.left)),
      right: Math.max(...g.map((r) => r.b.right)),
    };
  });
}

/** Small stable string hash (FNV-1a), so a band keeps its id while its strokes stay the same. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** One line of the student's work, as "Check my work" reads it. */
export type StudentLine =
  | { id: string; kind: 'entry'; entry: BoardEntry; text: string; unread: boolean; ts: number; y: number }
  | { id: string; kind: 'band'; band: Band; text: string; unread: boolean; ts: number; y: number };

/**
 * The student's lines in reading order (top to bottom): typed and older handwritten rows,
 * and handwritten bands. `rowY` gives the page y of a row once laid out (from the Sheet);
 * without it, rows keep their time order, which is the same order on a page written down.
 */
export function studentLines(page: Pick<BoardPage, 'entries' | 'strokes' | 'typed'>, rowY?: (id: string) => number | undefined): StudentLine[] {
  const out: StudentLine[] = [];
  page.entries.forEach((e, i) => {
    const text = e.text ?? e.ink?.typed ?? '';
    out.push({ id: e.id, kind: 'entry', entry: e, text, unread: Boolean(e.ink && !e.ink.typed?.trim()), ts: e.ts ?? i, y: rowY?.(e.id) ?? NaN });
  });
  for (const b of bandsOf(page.strokes)) {
    const text = page.typed?.[b.id] ?? '';
    out.push({ id: b.id, kind: 'band', band: b, text, unread: !text.trim(), ts: b.ts, y: b.bottom });
  }
  const anyY = out.every((l) => !Number.isNaN(l.y));
  return out.sort((a, b) => (anyY ? a.y - b.y : 0) || a.ts - b.ts);
}

/** The text of the work, one line per student line: what "Check my work" sends. */
export function workText(lines: StudentLine[]): string {
  return lines.map((l) => l.text).join('\n');
}

/** For the hint gate: a handwritten line not read yet still counts as a real try. */
export function effortText(lines: StudentLine[]): string {
  return lines.map((l) => (l.unread ? '(handwritten line)' : l.text)).join('\n');
}

/** Has the student written anything on this page? */
export function pageHasWork(page: Pick<BoardPage, 'entries' | 'strokes'>): boolean {
  return page.entries.some((e) => e.text?.trim() || e.ink) || page.strokes.some((s) => s.tool === 'pen');
}

/** Number of rules the paper shows: the content plus room to write, grown 10 rules at a time. */
export function pageRows(contentEnd: number, min = 16): number {
  return Math.max(min, Math.ceil((contentEnd + 4) / 10) * 10);
}
