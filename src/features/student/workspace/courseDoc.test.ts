import { describe, expect, it } from 'vitest';
import { DEMO_CLASSES } from '../../../demo';
import type { AssignmentPackDoc } from '../../../domain/schemas';
import { buildCourseDoc, findSource, fold, searchDoc } from './courseDoc';

const alg = DEMO_CLASSES.find((d) => d.class.id === 'demo-algebra-1')!;
const ex = (alg.packs.find((p) => p.kind === 'assignment') as AssignmentPackDoc).content.exercises[0];
const doc = buildCourseDoc(alg.packs, ex, 'Algebra 1');

describe('course document (A6)', () => {
  it('starts with the statement, then one page per notion', () => {
    expect(doc.pages[0].id).toBe(`statement:${ex.id}`);
    expect(doc.pages[0].blocks.some((b) => b.text.includes('3x + 5 = 20'))).toBe(true);
    expect(doc.pages.some((p) => p.id === 'n-inverse')).toBe(true);
  });
  it('never contains the hints or the method of an exercise', () => {
    const all = doc.pages.flatMap((p) => p.blocks.map((b) => b.text)).join('\n');
    for (const h of ex.hints) expect(all).not.toContain(h.text);
    for (const m of ex.methodSkeleton) expect(all).not.toContain(m);
  });
  it('finds the passage a reply comes from', () => {
    const at = findSource(doc, 'n-inverse')!;
    expect(doc.pages[at.page].id).toBe('n-inverse');
    expect(at.blocks.length).toBeGreaterThan(1);
    expect(findSource(doc, 'nope')).toBeNull();
  });
  it('searches without case or accents', () => {
    const hits = searchDoc(doc, 'BOTH SIDES');
    expect(hits.length).toBeGreaterThan(0);
    expect(fold('Équation')).toBe('equation');
    expect(searchDoc(doc, 'x')).toEqual([]);
  });
});
