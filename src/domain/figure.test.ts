// Drawings on the board: limits are enforced in code, and labels never give the answer away.
import { describe, expect, it } from 'vitest';
import { sanitizeFigure, shapePath, type Figure } from './figure';

const tri: Figure = {
  alt: 'Right triangle',
  shapes: [
    { type: 'polygon', points: [{ x: 40, y: 22 }, { x: 40, y: 122 }, { x: 176, y: 122 }] },
    { type: 'right_angle', points: [{ x: 40, y: 122 }, { x: 40, y: 22 }, { x: 176, y: 122 }] },
    { type: 'label', points: [{ x: 18, y: 78 }], text: '3' },
    { type: 'label', points: [{ x: 118, y: 64 }], text: 'c = ?' },
  ],
};
const ctx = { assignment: true, work: '', statement: 'A right triangle has legs 3 and 4. Find c.' };

describe('sanitizeFigure', () => {
  it('keeps a valid drawing as it is', () => {
    expect(sanitizeFigure(tri, ctx)?.shapes).toHaveLength(4);
  });
  it('drops a label that gives the answer in an assignment, keeps it in revision', () => {
    const leak: Figure = { ...tri, shapes: [...tri.shapes, { type: 'label', points: [{ x: 100, y: 40 }], text: 'c = 5' }] };
    expect(sanitizeFigure(leak, ctx)?.shapes.map((s) => s.text)).not.toContain('c = 5');
    expect(sanitizeFigure(leak, { ...ctx, assignment: false })?.shapes.map((s) => s.text)).toContain('c = 5');
  });
  it('caps the number of shapes, clamps points and cuts long labels', () => {
    const many: Figure = {
      alt: 'x',
      shapes: Array.from({ length: 30 }, (_, i) => ({ type: 'segment' as const, points: [{ x: -50, y: i }, { x: 900, y: 999 }] })),
    };
    const out = sanitizeFigure(many, ctx)!;
    expect(out.shapes).toHaveLength(12);
    expect(out.shapes[0].points[0].x).toBe(0);
    expect(out.shapes[0].points[1]).toEqual({ x: 200, y: 150 });
    const long = sanitizeFigure({ alt: 'x', shapes: [{ type: 'label', points: [{ x: 1, y: 1 }], text: 'a very long label indeed' }] }, ctx)!;
    expect(long.shapes[0].text!.length).toBeLessThanOrEqual(14);
  });
  it('drops shapes without enough points and returns null when nothing is left', () => {
    expect(sanitizeFigure({ alt: 'x', shapes: [{ type: 'polygon', points: [{ x: 1, y: 1 }] }] }, ctx)).toBeNull();
    expect(sanitizeFigure(undefined, ctx)).toBeNull();
  });
});

describe('shapePath', () => {
  it('closes polygons and draws the right-angle square along both sides', () => {
    expect(shapePath(tri.shapes[0])).toBe('M40 22 L40 122 L176 122 Z');
    expect(shapePath(tri.shapes[1])).toBe('M40 110 L52 110 L52 122');
  });
});
