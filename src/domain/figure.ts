/*
  figure.ts: the small drawings the tutor can make on the board before it writes
  (design section 4, "Drawings"). A figure is a short list of shapes in a 200 x 150 box:

    polygon      points (3 to 8)              a triangle, a rectangle...
    segment      points [from, to]            a side, a height, an arrow shaft
    circle       points [centre], r           a circle
    right_angle  points [corner, a, b]        the little square at a right angle
    label        points [at], text            "3", "c = ?", "A"

  Limits are enforced in code, whatever a model returns: at most 12 shapes, coordinates
  clamped into the box, labels of at most 14 characters. In an assignment, a label that
  would give the answer away ("c = 5") is dropped by the same leak rules as the messages.
*/
import { z } from 'zod';
import { ruleGuard } from './leakRules';

export const FIGURE_W = 200;
export const FIGURE_H = 150;
export const MAX_SHAPES = 12;
export const MAX_LABEL = 14;

const PointSchema = z.object({ x: z.number(), y: z.number() });
export const ShapeSchema = z.object({
  type: z.enum(['polygon', 'segment', 'circle', 'right_angle', 'label']),
  points: z.array(PointSchema).min(1).max(8),
  r: z.number().optional(),
  text: z.string().optional(),
});
export const FigureSchema = z.object({
  /** What the figure shows, read by screen readers ("Right triangle with legs 3 and 4"). */
  alt: z.string().max(120).default('A figure drawn by the tutor'),
  shapes: z.array(ShapeSchema).max(40),
});

export type Point = z.infer<typeof PointSchema>;
export type Shape = z.infer<typeof ShapeSchema>;
export type Figure = z.infer<typeof FigureSchema>;

/** JSON Schema fragment for the model (no $ref, no oneOf: on-device decoding supports little). */
export const FIGURE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    alt: { type: 'string' },
    shapes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['polygon', 'segment', 'circle', 'right_angle', 'label'] },
          points: {
            type: 'array',
            items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] },
          },
          r: { type: 'number' },
          text: { type: 'string' },
        },
        required: ['type', 'points'],
      },
    },
  },
  required: ['shapes'],
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const clampPoint = (p: Point): Point => ({ x: clamp(p.x, 0, FIGURE_W), y: clamp(p.y, 0, FIGURE_H) });

/** How many points each shape needs at least. */
const MIN_POINTS: Record<Shape['type'], number> = { polygon: 3, segment: 2, circle: 1, right_angle: 3, label: 1 };

export type FigureContext = { assignment: boolean; work: string; statement: string };

/**
 * Makes any figure safe to draw: shapes with too few points are dropped, coordinates are
 * clamped, labels are cut to 14 characters, and in an assignment a label that gives a
 * value away is removed. Returns null when nothing drawable is left.
 */
export function sanitizeFigure(fig: Figure | undefined, ctx: FigureContext): Figure | null {
  if (!fig) return null;
  const out: Shape[] = [];
  for (const s of fig.shapes) {
    if (out.length >= MAX_SHAPES) break;
    if (s.points.length < MIN_POINTS[s.type]) continue;
    const shape: Shape = { type: s.type, points: s.points.slice(0, s.type === 'polygon' ? 8 : MIN_POINTS[s.type]).map(clampPoint) };
    if (s.type === 'circle') shape.r = clamp(s.r ?? 20, 2, 75);
    if (s.type === 'label') {
      const text = (s.text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL);
      if (!text) continue;
      if (ctx.assignment && labelLeaks(text, ctx)) continue;
      shape.text = text;
    }
    out.push(shape);
  }
  return out.length ? { alt: (fig.alt || 'A figure drawn by the tutor').slice(0, 120), shapes: out } : null;
}

/** A label like "c = 5" names the answer; "c = ?" or "3" do not. */
export function labelLeaks(text: string, ctx: { work: string; statement: string }): boolean {
  return ruleGuard(text, { work: ctx.work, statement: ctx.statement }).verdict === 'leak';
}

/** Rough length of the outline of a shape, to time its drawing. */
export function shapeLength(s: Shape): number {
  const d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  if (s.type === 'circle') return 2 * Math.PI * (s.r ?? 20);
  if (s.type === 'polygon') return s.points.reduce((sum, p, i) => sum + d(p, s.points[(i + 1) % s.points.length]), 0);
  if (s.type === 'segment') return d(s.points[0], s.points[1]);
  if (s.type === 'right_angle') return 24;
  return 0;
}

/** SVG path of a stroke shape (labels have none). */
export function shapePath(s: Shape): string {
  const P = (p: Point) => `${round(p.x)} ${round(p.y)}`;
  if (s.type === 'polygon') return `M${s.points.map(P).join(' L')} Z`;
  if (s.type === 'segment') return `M${P(s.points[0])} L${P(s.points[1])}`;
  if (s.type === 'circle') {
    const [c] = s.points;
    const r = s.r ?? 20;
    return `M${round(c.x + r)} ${round(c.y)} A${r} ${r} 0 1 1 ${round(c.x - r)} ${round(c.y)} A${r} ${r} 0 1 1 ${round(c.x + r)} ${round(c.y)}`;
  }
  if (s.type === 'right_angle') {
    // A 12-unit square in the corner, along the two sides that meet there.
    const [o, a, b] = s.points;
    const u = unit(o, a);
    const v = unit(o, b);
    const k = 12;
    const p1 = { x: o.x + u.x * k, y: o.y + u.y * k };
    const p2 = { x: o.x + (u.x + v.x) * k, y: o.y + (u.y + v.y) * k };
    const p3 = { x: o.x + v.x * k, y: o.y + v.y * k };
    return `M${P(p1)} L${P(p2)} L${P(p3)}`;
  }
  return '';
}

function unit(a: Point, b: Point): Point {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
}
const round = (n: number) => Math.round(n * 10) / 10;
