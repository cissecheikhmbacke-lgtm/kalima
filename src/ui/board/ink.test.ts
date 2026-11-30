// Handwriting helpers: smoothing, cropping onto the rules, and the typed-math prettifier.
import { describe, expect, it } from 'vitest';
import { cropInk, prettyMath, toPath, type Pt } from './ink';

describe('prettyMath', () => {
  it('writes typed math the way a teacher would', () => {
    expect(prettyMath('c^2 = 3^2 + 4^2')).toBe('c² = 3² + 4²');
    expect(prettyMath('c = sqrt(25) -> 5')).toBe('c = √25 → 5');
    expect(prettyMath('3x = 20 - 5')).toBe('3x = 20 − 5');
    expect(prettyMath('2*3')).toBe('2×3');
  });
});

describe('toPath', () => {
  it('draws a dot for a single point and curves for more', () => {
    expect(toPath([[1, 2]])).toBe('M1 2l0.1 0');
    const d = toPath([[0, 0], [10, 10], [20, 0]]);
    expect(d.startsWith('M0 0Q10 10')).toBe(true);
    expect(d.endsWith('L20 0')).toBe(true);
  });
});

describe('cropInk', () => {
  const stroke = (pts: Pt[]) => ({ d: toPath(pts), pts });
  it('crops to the bounding box and keeps one row for a short line', () => {
    const ink = cropInk([stroke([[100, 50], [160, 70]])])!;
    expect(ink.rows).toBe(1);
    expect(ink.vb).toBe('96 46 68 28');
    // Height 34 px for one row, width keeps the 68:28 proportions.
    expect(ink.w).toBe(Math.round((68 * 34) / 28));
  });
  it('uses up to 4 rows for tall writing', () => {
    expect(cropInk([stroke([[0, 0], [20, 200]])])!.rows).toBe(4);
  });
  it('returns null without strokes', () => {
    expect(cropInk([])).toBeNull();
  });
});
