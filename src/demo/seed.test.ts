// The seeded demo week (N4): valid chats, pages already written, marks that line up, and no
import 'fake-indexeddb/auto';
// final answer written by the tutor in an assignment.
import { describe, expect, it } from 'vitest';
import { demoChats, handwrite } from './seed';
import { studentLines, workText } from '../ui/board/notebook';
import { looksLikeFinalResult } from '../domain/policy';

describe('demo week', () => {
  const chats = demoChats(Date.UTC(2026, 10, 30, 12));
  it('has 6 to 8 past chats over the last week, in both modes', () => {
    expect(chats.length).toBeGreaterThanOrEqual(6);
    expect(chats.length).toBeLessThanOrEqual(8);
    expect(chats.every((c) => c.finishedAt)).toBe(true);
    expect(new Set(chats.map((c) => c.classId)).size).toBe(5);
    expect(chats.some((c) => c.packId.includes('course'))).toBe(true);
  });
  it('opens each chat on a written page, with handwriting', () => {
    for (const c of chats) {
      const pg = c.pages![0];
      expect(pg.entries.length + pg.strokes.length, c.id).toBeGreaterThan(0);
    }
    expect(chats.filter((c) => c.pages![0].strokes.length).length).toBeGreaterThanOrEqual(4);
  });
  it('keeps the marks on the lines they were made for', () => {
    for (const c of chats) {
      const check = [...c.messages].reverse().find((m) => m.reply?.sheet?.annotations?.length);
      if (!check) continue;
      const lines = studentLines(c.pages![0]);
      const snap = check.workSnapshot ?? '';
      expect(workText(lines).startsWith(snap), c.id).toBe(true);
      for (const a of check.reply!.sheet!.annotations!) expect(a.studentLine).toBeLessThanOrEqual(snap.split('\n').length);
    }
  });
  it('never writes a final answer for the student in an assignment', () => {
    for (const c of chats.filter((x) => !x.packId.includes('course')))
      for (const m of c.messages.filter((x) => x.role === 'tutor' && x.source !== 'pack'))
        for (const l of m.reply?.sheet?.lines ?? []) expect(looksLikeFinalResult(l.text), l.text).toBe(false);
  });
  it('writes by hand on the given rule', () => {
    const s = handwrite('3x', 2);
    const ys = s.flatMap((k) => k.pts.map((p) => p[1]));
    expect(Math.max(...ys)).toBeLessThanOrEqual(38 * 4);
    expect(Math.min(...ys)).toBeGreaterThan(38 * 3 - 10);
  });
});

describe('demo seed version (A1)', () => {
  it('adds the missing courses and chats to an old demo state without touching what the student wrote', async () => {
    const { db } = await import('../data/db');
    const { seedDemoStudent, DEMO_SEED_VERSION } = await import('./seed');
    const { DEMO_CLASSES } = await import('./index');
    await db.delete();
    await db.open();
    // The old state: one demo class, one chat the student wrote, no seed version stored.
    const alg = DEMO_CLASSES.find((d) => d.class.id === 'demo-algebra-1')!;
    await db.classes.put({ id: alg.class.id, cls: { ...alg.class, name: 'Algebra (mine)' }, packs: alg.packs, source: 'demo', joinedAt: 5 });
    const mine = { id: 'mine', classId: alg.class.id, packId: alg.packs[0].id, startedAt: 1, updatedAt: 2, work: {}, progress: {}, outgoing: [], messages: [{ id: 'q', role: 'student' as const, ts: 1, text: 'my question' }] };
    await db.sessions.put(mine);
    const first = await seedDemoStudent(Date.UTC(2026, 10, 30, 12));
    expect(first.classes).toBe(4);
    expect(first.chats).toBeGreaterThanOrEqual(6);
    expect((await db.classes.get('demo-algebra-1'))!.cls.name).toBe('Algebra (mine)');
    expect((await db.classes.get('demo-algebra-1'))!.joinedAt).toBe(5);
    expect(await db.sessions.get('mine')).toEqual(mine);
    expect((await db.meta.get('demoSeed'))!.value).toBe(DEMO_SEED_VERSION);
    // Up to date: nothing more is added, even if the student deleted a seeded chat.
    await db.sessions.delete('demo-s-geo-1');
    expect(await seedDemoStudent()).toEqual({ classes: 0, chats: 0 });
    expect(await db.sessions.get('demo-s-geo-1')).toBeUndefined();
  });
});
