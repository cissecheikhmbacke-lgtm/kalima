// The bundled demo packs must be valid against the same schemas as real packs,
// and must not contain anything that looks like a final answer in hints.
import { describe, expect, it } from 'vitest';
import { DEMO_CLASSES, SAMPLES, demoByCode } from './index';
import { hintSuspectsFinalAnswer, looksLikeFinalResult } from '../domain/policy';

describe('demo content', () => {
  it('parses the five classes', () => {
    expect(DEMO_CLASSES).toHaveLength(5);
    expect(demoByCode('PHYS21')?.class.teacherName).toBe('Mr. Faye');
    expect(demoByCode('CHEM12')?.class.teacherName).toBe('Mrs. Ba');
    expect(demoByCode('GEO305')?.class.teacherName).toBe('Mrs. Sow');
    expect(demoByCode('demo42')?.class.teacherName).toBe('Ms. Diallo');
    expect(demoByCode('ALGO24')?.class.teacherName).toBe('Dr. Ndiaye');
  });
  it('has the expected packs and policies', () => {
    const alg = demoByCode('DEMO42')!;
    const course = alg.packs.find((p) => p.kind === 'course')!;
    expect(course.kind === 'course' && course.content.notions.length).toBeGreaterThanOrEqual(6);
    expect(course.kind === 'course' && course.content.quiz).toHaveLength(5);
    const hw = alg.packs.find((p) => p.kind === 'assignment')!;
    expect(hw.kind === 'assignment' && hw.content.exercises).toHaveLength(3);
    expect(hw.policy.inference).toBe('prefer_on_device');
    const algo = demoByCode('ALGO24')!;
    expect(algo.packs.every((p) => p.policy.inference === 'strict_on_device' && p.policy.maxHintsPerExercise === 2)).toBe(true);
  });
  it('has unique item ids inside each class', () => {
    for (const d of DEMO_CLASSES) {
      const ids: string[] = [];
      for (const p of d.packs) {
        if (p.kind === 'course') {
          const c = p.content;
          ids.push(...c.notions.map((x) => x.id), ...c.prerequisites.map((x) => x.id), ...c.falseClaims.map((x) => x.id), ...c.misconceptions.map((x) => x.id));
        } else {
          const a = p.content;
          ids.push(...a.exercises.map((x) => x.id), ...a.exercises.flatMap((e) => e.misconceptions.map((m) => m.id)), ...a.prerequisites.map((x) => x.id), ...a.falseClaims.map((x) => x.id));
        }
      }
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('never puts a final answer in assignment hints or samples', () => {
    for (const d of DEMO_CLASSES)
      for (const p of d.packs)
        if (p.kind === 'assignment')
          for (const e of p.content.exercises)
            for (const h of e.hints) expect(hintSuspectsFinalAnswer(h.text), h.text).toBe(false);
    for (const s of SAMPLES) for (const line of s.work.split('\n')) expect(looksLikeFinalResult(line), line).toBe(false);
  });
  it('draws the Pythagoras triangle, and the assignment board stops before the answer', () => {
    const geo = demoByCode('GEO305')!;
    const hw = geo.packs.find((p) => p.kind === 'assignment')!;
    const ex = hw.kind === 'assignment' ? hw.content.exercises[0] : undefined;
    expect(ex?.board?.figure?.shapes.length).toBeGreaterThan(0);
    expect(ex?.board?.lines).toEqual(['a² + b² = c²', 'Your turn: put 3 and 4 in']);
    for (const l of ex!.board!.lines) expect(looksLikeFinalResult(l)).toBe(false);
    expect(ex!.board!.figure!.shapes.map((s) => s.text).filter(Boolean)).not.toContain('5');
    const course = geo.packs.find((p) => p.kind === 'course')!;
    const notion = course.kind === 'course' ? course.content.notions.find((n) => n.board) : undefined;
    expect(notion?.board?.lines).toEqual(['a² + b² = c²', '3² + 4² = c²', '9 + 16 = 25 = c²', 'c = √25 = 5']);
  });
});
