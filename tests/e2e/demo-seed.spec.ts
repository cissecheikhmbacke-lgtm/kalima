// A1: a browser that opened the demo before the new seed (old demo state in Dexie, no seed
// version) gets the missing courses and chats, and keeps what the student wrote.
// No cloud: Firestore and Gemini calls are blocked, the demo falls back to the bundled packs.
import { expect, test } from '@playwright/test';

test('an old demo state is brought up to date without touching the student chat', async ({ page }) => {
  await page.route(/firestore\.googleapis\.com|generateContent|firebasevertexai|firebaselogging/, (r) => r.abort());
  await page.goto('/help');
  // The state an old visit left: the Algebra class and one chat the student wrote, nothing more.
  await page.evaluate(async () => {
    const { db } = await import('/src/data/db.ts');
    const { DEMO_CLASSES } = await import('/src/demo/index.ts');
    await db.delete();
    await db.open();
    const alg = DEMO_CLASSES.find((d: { class: { id: string } }) => d.class.id === 'demo-algebra-1')!;
    await db.classes.put({ id: alg.class.id, cls: alg.class, packs: alg.packs, source: 'demo', joinedAt: Date.now() - 1e6 });
    await db.sessions.put({
      id: 'old-mine', classId: alg.class.id, packId: 'alg-course-linear', startedAt: Date.now() - 9e5, updatedAt: Date.now() - 9e5,
      work: {}, progress: {}, outgoing: [],
      messages: [{ id: 'q1', role: 'student', ts: Date.now() - 9e5, text: 'My own old question about brackets', action: 'ask' }],
    });
  });
  await page.goto('/demo');
  await expect(page).toHaveURL(/\/learn\//, { timeout: 30_000 });
  const recents = page.getByRole('navigation', { name: 'Recent chats' }).getByRole('link');
  await expect.poll(() => recents.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(8);
  await expect(page.locator('[data-testid^="side-class-"]')).toHaveCount(5);
  await expect(page.getByRole('link', { name: /My own old question about brackets/ })).toBeVisible();
  const kept = await page.evaluate(async () => {
    const { db } = await import('/src/data/db.ts');
    return { s: await db.sessions.get('old-mine'), v: await db.meta.get('demoSeed') };
  });
  expect(kept.s.messages[0].text).toBe('My own old question about brackets');
  expect(kept.v.value).toBeGreaterThanOrEqual(2);
});
