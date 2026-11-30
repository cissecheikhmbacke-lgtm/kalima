/*
  gestures.ts: the geometry behind the notebook tools (Journée Notebook, N1 and N6).

    hits / strokesUnder    the eraser: which strokes a pointer path touches.
    cutStrokes             the precise eraser: strokes are cut where the eraser passes.
    isScribble             scribble to erase: a quick zig-zag (3 or more turns in x within a
                           short span) over existing ink.
    straighten             hold to straighten: a rough line, polygon or circle becomes a clean
                           segment, polygon with straight sides, or ellipse.
    inLasso / moved ...    the lasso: which strokes a loop encloses, and moving, scaling and
                           tidying them.

  All pure and in page pixels, so they are unit-tested without a browser.
*/
import type { InkStroke } from '../../data/db';
import { ROW, boxOf, bandAt } from './notebook';

export type P = [number, number];

export function distToSeg(p: P, a: P, b: P): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Does a point come within `r` of a stroke (its width counted)? */
export function hits(s: InkStroke, p: P, r: number): boolean {
  const reach = r + s.width / 2;
  const b = boxOf(s.pts);
  if (p[0] < b.left - reach || p[0] > b.right + reach || p[1] < b.top - reach || p[1] > b.bottom + reach) return false;
  if (s.pts.length === 1) return Math.hypot(p[0] - s.pts[0][0], p[1] - s.pts[0][1]) <= reach;
  for (let i = 1; i < s.pts.length; i++) if (distToSeg(p, s.pts[i - 1], s.pts[i]) <= reach) return true;
  return false;
}

/** Ids of the strokes a pointer path touches. */
export function strokesUnder(strokes: InkStroke[], path: P[], r: number, only?: (s: InkStroke) => boolean): string[] {
  const out = new Set<string>();
  for (const s of strokes) {
    if (only && !only(s)) continue;
    if (path.some((p) => hits(s, p, r))) out.add(s.id);
  }
  return [...out];
}

/**
 * The precise eraser: every point of a stroke within `r` of the eraser path is removed and
 * the stroke is cut there. Pieces of one point are dropped. New pieces get new ids.
 */
export function cutStrokes(strokes: InkStroke[], path: P[], r: number, newId: () => string, only?: (s: InkStroke) => boolean): InkStroke[] {
  const out: InkStroke[] = [];
  for (const s of strokes) {
    if ((only && !only(s)) || !path.some((p) => hits(s, p, r))) {
      out.push(s);
      continue;
    }
    const reach = r + s.width / 2;
    let piece: P[] = [];
    const pieces: P[][] = [];
    for (const q of s.pts) {
      const gone = path.some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= reach);
      if (gone) {
        if (piece.length > 1) pieces.push(piece);
        piece = [];
      } else piece.push(q);
    }
    if (piece.length > 1) pieces.push(piece);
    for (const pc of pieces) out.push({ ...s, id: newId(), pts: pc });
  }
  return out;
}

/**
 * Scribble to erase: 3 or more changes of horizontal direction, each turn at least 6 px
 * apart, the whole thing within a short span (under 7 rules wide and 2 rules high).
 */
export function isScribble(pts: P[]): boolean {
  if (pts.length < 8) return false;
  const b = boxOf(pts);
  const w = b.right - b.left;
  const h = b.bottom - b.top;
  if (w < 14 || w > ROW * 7 || h > ROW * 2) return false;
  let dir = 0;
  let turns = 0;
  let anchor = pts[0][0];
  for (const [x] of pts) {
    const d = x - anchor;
    if (Math.abs(d) < 6) continue;
    const nd = Math.sign(d);
    if (dir && nd !== dir) turns++;
    dir = nd;
    anchor = x;
  }
  // The pen must travel far more than the span it covers: that is what a scribble is.
  let travel = 0;
  for (let i = 1; i < pts.length; i++) travel += Math.abs(pts[i][0] - pts[i - 1][0]);
  return turns >= 3 && travel > w * 2.6;
}

const pathLen = (pts: P[]) => pts.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** Ramer-Douglas-Peucker: the few points that carry the shape of a rough line. */
export function simplify(pts: P[], eps: number): P[] {
  if (pts.length < 3) return pts;
  let max = 0;
  let idx = 0;
  const a = pts[0];
  const b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distToSeg(pts[i], a, b);
    if (d > max) {
      max = d;
      idx = i;
    }
  }
  if (max <= eps) return [a, b];
  const left = simplify(pts.slice(0, idx + 1), eps);
  return [...left.slice(0, -1), ...simplify(pts.slice(idx), eps)];
}

/**
 * Hold to straighten: the clean version of a rough shape, or null when it is not one.
 *   - an open stroke whose ends are far apart and which stays close to its chord: a segment;
 *   - a closed stroke with 3 to 6 corners: a polygon with straight sides;
 *   - a closed stroke with no clear corner: an ellipse in its bounding box.
 */
export function straighten(pts: P[]): { kind: 'segment' | 'polygon' | 'ellipse'; pts: P[] } | null {
  if (pts.length < 4) return null;
  const len = pathLen(pts);
  if (len < 24) return null;
  const a = pts[0];
  const z = pts[pts.length - 1];
  const gap = Math.hypot(z[0] - a[0], z[1] - a[1]);
  const b = boxOf(pts);
  const size = Math.max(b.right - b.left, b.bottom - b.top);
  const closed = gap < Math.max(18, size * 0.22);
  if (!closed) {
    const off = Math.max(...pts.map((p) => distToSeg(p, a, z)));
    return off < Math.max(8, gap * 0.08) ? { kind: 'segment', pts: [a, z] } : null;
  }
  const loop: P[] = [...pts.slice(0, -1), a];
  const corners = simplify(loop, Math.max(6, size * 0.09));
  const n = corners.length - 1; // the last point repeats the first
  if (n >= 3 && n <= 6) {
    // A polygon only if its straight sides really follow the stroke.
    const poly = corners.slice(0, n);
    const off = pts.reduce((m, p) => Math.max(m, Math.min(...poly.map((c, i) => distToSeg(p, c, poly[(i + 1) % n])))), 0);
    if (off < size * 0.12) return { kind: 'polygon', pts: [...poly, poly[0]] };
  }
  const cx = (b.left + b.right) / 2;
  const cy = (b.top + b.bottom) / 2;
  const rx = (b.right - b.left) / 2;
  const ry = (b.bottom - b.top) / 2;
  if (rx < 6 || ry < 6) return null;
  const ring: P[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    ring.push([round(cx + rx * Math.cos(t)), round(cy + ry * Math.sin(t))]);
  }
  return { kind: 'ellipse', pts: ring };
}

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Points every `step` px along a polyline. A straightened shape keeps straight sides once the
 * ink is smoothed into curves (the smoothing goes through midpoints of close points).
 */
export function densifyLine(pts: P[], step = 3): P[] {
  const out: P[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([round(ax + ((bx - ax) * k) / n), round(ay + ((by - ay) * k) / n)]);
  }
  return out;
}

/** Is a point inside a closed loop (even-odd rule)? */
export function inPolygon(p: P, poly: P[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The lasso: strokes with most of their points inside the loop. */
export function inLasso(strokes: InkStroke[], loop: P[]): string[] {
  if (loop.length < 3) return [];
  return strokes.filter((s) => s.pts.filter((p) => inPolygon(p, loop)).length >= s.pts.length * 0.6).map((s) => s.id);
}

export function moveStrokes(strokes: InkStroke[], ids: Set<string>, dx: number, dy: number): InkStroke[] {
  return strokes.map((s) => (ids.has(s.id) ? { ...s, pts: s.pts.map(([x, y]) => [round(x + dx), round(y + dy)] as P) } : s));
}

/** Scales the selected strokes from the top-left corner of their box. */
export function scaleStrokes(strokes: InkStroke[], ids: Set<string>, k: number): InkStroke[] {
  const sel = strokes.filter((s) => ids.has(s.id));
  if (!sel.length) return strokes;
  const b = boxOf(sel.flatMap((s) => s.pts));
  return strokes.map((s) => (ids.has(s.id) ? { ...s, pts: s.pts.map(([x, y]) => [round(b.left + (x - b.left) * k), round(b.top + (y - b.top) * k)] as P) } : s));
}

/**
 * Tidy (Goodnotes-style): the selected handwriting is put back on its rules. Each line of the
 * selection (grouped by band) is moved so its baseline sits on the nearest rule, its slant is
 * evened out (the drift of the baseline across the line is removed) and the gaps between its
 * words are made even.
 */
export function tidy(strokes: InkStroke[], ids: Set<string>): InkStroke[] {
  const sel = strokes.filter((s) => ids.has(s.id) && s.tool === 'pen');
  if (!sel.length) return strokes;
  const byBand = new Map<number, InkStroke[]>();
  for (const s of sel) {
    const band = bandAt(boxOf(s.pts).bottom - 9);
    byBand.set(band, [...(byBand.get(band) ?? []), s]);
  }
  const next = new Map<string, InkStroke>();
  for (const [band, group] of byBand) {
    const rule = (band + 1) * ROW - 4; // where the bottom of the letters should sit
    // Slant: a line through the bottoms of the strokes, from left to right.
    const bottoms = group.map((s) => {
      const b = boxOf(s.pts);
      return [(b.left + b.right) / 2, b.bottom] as P;
    });
    const slope = fitSlope(bottoms);
    const x0 = Math.min(...group.map((s) => boxOf(s.pts).left));
    // Words: strokes whose boxes overlap or nearly touch belong to one word.
    const sorted = [...group].sort((a, b) => boxOf(a.pts).left - boxOf(b.pts).left);
    const words: InkStroke[][] = [];
    let right = -Infinity;
    for (const s of sorted) {
      const b = boxOf(s.pts);
      if (words.length && b.left <= right + 10) words[words.length - 1].push(s);
      else words.push([s]);
      right = Math.max(right, b.right);
    }
    let cursor = x0;
    for (const w of words) {
      const wb = boxOf(w.flatMap((s) => s.pts));
      const shiftX = cursor - wb.left;
      for (const s of w) {
        const pts = s.pts.map(([x, y]) => [x, y - slope * (x - x0)] as P);
        const bottom = Math.max(...group.flatMap((g) => g.pts.map(([x, y]) => y - slope * (x - x0))));
        const dy = rule - bottom;
        next.set(s.id, { ...s, pts: pts.map(([x, y]) => [round(x + shiftX), round(y + dy)] as P) });
      }
      cursor += wb.right - wb.left + 14; // one even gap between words
    }
  }
  return strokes.map((s) => next.get(s.id) ?? s);
}

function fitSlope(pts: P[]): number {
  if (pts.length < 2) return 0;
  const mx = pts.reduce((n, p) => n + p[0], 0) / pts.length;
  const my = pts.reduce((n, p) => n + p[1], 0) / pts.length;
  let num = 0;
  let den = 0;
  for (const [x, y] of pts) {
    num += (x - mx) * (y - my);
    den += (x - mx) * (x - mx);
  }
  const k = den ? num / den : 0;
  return Math.max(-0.3, Math.min(0.3, k));
}
