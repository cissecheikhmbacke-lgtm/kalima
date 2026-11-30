/*
  demo/index.ts: the bundled demo classes (spec section 10; Physics and Chemistry added on the
  Journée Notebook, N4).

  They are written by hand (not generated) and validated with the same zod schemas as
  real packs. Because they ship inside the app, joining with DEMO42, ALGO24 or GEO305 works even
  when Firestore can't be reached: judges can try Kalima in seconds, online or not.
*/
import algebra from './algebra.json';
import algorithms from './algorithms.json';
import geometry from './geometry.json';
import physics from './physics.json';
import chemistry from './chemistry.json';
import { ClassDocSchema, PackDocSchema, type ClassDoc, type PackDoc } from '../domain/schemas';

export type DemoClass = { class: ClassDoc; packs: PackDoc[] };

function parse(raw: unknown): DemoClass {
  const r = raw as { class: unknown; packs: unknown[] };
  return { class: ClassDocSchema.parse(r.class), packs: r.packs.map((p) => PackDocSchema.parse(p)) };
}

export const DEMO_CLASSES: DemoClass[] = [parse(algebra), parse(algorithms), parse(geometry), parse(physics), parse(chemistry)];

export const DEMO_CODES = DEMO_CLASSES.map((d) => d.class.code);

export function demoByCode(code: string): DemoClass | undefined {
  return DEMO_CLASSES.find((d) => d.class.code === code.toUpperCase());
}

export function demoById(classId: string): DemoClass | undefined {
  return DEMO_CLASSES.find((d) => d.class.id === classId);
}

export { SAMPLES } from './samples';
