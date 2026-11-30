import { describe, expect, it } from 'vitest';
import type { InkStroke } from '../../data/db';
import { cutStrokes, densifyLine, inLasso, isScribble, moveStrokes, scaleStrokes, straighten, strokesUnder, tidy, type P } from './gestures';
import { ROW, boxOf } from './notebook';

const stroke = (id: string, pts: P[], tool: InkStroke['tool'] = 'pen'): InkStroke => ({ id, pts, color: 'ink', width: 2.6, tool, ts: 1 });
const line = (x0: number, x1: number, y: number, step = 4): P[] => {
  const out: P[] = [];
  for (let x = x0; x <= x1; x += step) out.push([x, y]);
  return out;
};

describe('eraser', () => {
  it('finds the strokes a path touches', () => {
    const s = [stroke('a', line(0, 100, 50)), stroke('b', line(0, 100, 150))];
    expect(strokesUnder(s, [[50, 55]], 9)).toEqual(['a']);
    expect(strokesUnder(s, [[50, 100]], 9)).toEqual([]);
  });

  it('only erases highlighter when asked', () => {
    const s = [stroke('a', line(0, 100, 50)), stroke('h', line(0, 100, 52), 'highlighter')];
    expect(strokesUnder(s, [[50, 51]], 9, (k) => k.tool === 'highlighter')).toEqual(['h']);
  });

  it('cuts a stroke where the precise eraser passes', () => {
    let i = 0;
    const out = cutStrokes([stroke('a', line(0, 100, 50))], [[50, 50]], 6, () => `n${++i}`);
    expect(out).toHaveLength(2);
    expect(Math.max(...out[0].pts.map((p) => p[0]))).toBeLessThan(45);
    expect(Math.min(...out[1].pts.map((p) => p[0]))).toBeGreaterThan(55);
  });
});

describe('scribble to erase', () => {
  it('sees a quick zig-zag', () => {
    const z: P[] = [];
    for (let k = 0; k < 6; k++) z.push(...line(0, 60, 40 + k * 2, 6).map(([x, y]) => [k % 2 ? 60 - x : x, y] as P));
    expect(isScribble(z)).toBe(true);
  });
  it('does not take a word for a scribble', () => {
    expect(isScribble(line(0, 120, 40))).toBe(false);
  });
});

describe('hold to straighten', () => {
  it('makes a wobbly line straight', () => {
    const wobbly = line(0, 200, 0).map(([x], i) => [x, i % 2 ? 2 : -2] as P);
    const r = straighten(wobbly);
    expect(r?.kind).toBe('segment');
    expect(r?.pts).toHaveLength(2);
  });
  it('makes a rough triangle a polygon with three sides', () => {
    const tri: P[] = [...line(0, 120, 100).map(([x, y]) => [x, y + (x % 8 ? 1 : -1)] as P)];
    for (let t = 0; t <= 1; t += 0.05) tri.push([120 - 120 * t, 100 - 100 * t]);
    for (let t = 0; t <= 1; t += 0.05) tri.push([0, 100 * t]);
    const r = straighten(tri);
    expect(r?.kind).toBe('polygon');
    expect(r!.pts.length - 1).toBe(3);
  });
  it('makes a rough circle an ellipse', () => {
    const c: P[] = [];
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.15) c.push([100 + 50 * Math.cos(a) + Math.sin(a * 7), 100 + 40 * Math.sin(a)]);
    expect(straighten(c)?.kind).toBe('ellipse');
  });
});

describe('lasso', () => {
  const s = [stroke('a', line(10, 40, 50)), stroke('b', line(200, 240, 50))];
  const loop: P[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
  it('selects what the loop encloses', () => {
    expect(inLasso(s, loop)).toEqual(['a']);
  });
  it('moves and scales the selection only', () => {
    const moved = moveStrokes(s, new Set(['a']), 5, 10);
    expect(moved[0].pts[0]).toEqual([15, 60]);
    expect(moved[1]).toBe(s[1]);
    const big = scaleStrokes(s, new Set(['a']), 2);
    expect(boxOf(big[0].pts).right).toBe(66);
  });
  it('tidies a slanted line onto its rule', () => {
    const slanted = [stroke('w1', [[20, 60], [40, 64]]), stroke('w2', [[80, 66], [100, 70]])];
    const out = tidy(slanted, new Set(['w1', 'w2']));
    const bottoms = out.map((k) => boxOf(k.pts).bottom);
    expect(Math.abs(bottoms[0] - bottoms[1])).toBeLessThan(4);
    expect(Math.max(...bottoms)).toBeCloseTo(ROW * 2 - 4, 0);
  });
});

describe('straight sides stay straight', () => {
  it('puts points every few pixels along each side', () => {
    const d = densifyLine([[0, 0], [30, 0], [30, 30]], 3);
    expect(d.length).toBe(21);
    expect(d.every(([x, y]) => y === 0 || x === 30)).toBe(true);
  });
});
