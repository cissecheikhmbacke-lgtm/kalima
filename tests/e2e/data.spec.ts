// Task 7: joining stores packs locally; an event created offline is sent after reconnect.
import { expect, test, type Page } from '@playwright/test';

type K = {
  joinClass: (c: string) => Promise<{ joined?: { packs: unknown[]; source: string }; error?: string }>;
  enqueue: (classId: string, coll: string, payload: Record<string, unknown>) => Promise<void>;
  pendingCount: () => Promise<number>;
  db: { classes: { get: (id: string) => Promise<{ packs: unknown[] } | undefined> } };
};
const k = (page: Page) => page.waitForFunction(() => (window as unknown as { __kalima?: K }).__kalima);

test('join DEMO42 stores packs, offline event is flushed on reconnect', async ({ page, context }) => {
  const dropped: string[] = [];
  page.on('console', (m) => m.text().includes('dropped outbox item') && dropped.push(m.text()));
  await page.goto('/');
  await k(page);
  const res = await page.evaluate(async () => {
    const r = await (window as unknown as { __kalima: K }).__kalima.joinClass('DEMO42');
    return { n: r.joined?.packs.length, source: r.joined?.source, error: r.error };
  });
  expect(res.error).toBeUndefined();
  expect(res.n).toBe(2);
  console.log('joined from', res.source);
  const stored = await page.evaluate(async () => (await (window as unknown as { __kalima: K }).__kalima.db.classes.get('demo-algebra-1'))?.packs.length);
  expect(stored).toBe(2);

  await context.setOffline(true);
  await page.evaluate(async () => {
    await (window as unknown as { __kalima: K }).__kalima.enqueue('demo-algebra-1', 'events', {
      packId: 'alg-hw-linear-1',
      exerciseId: 'alg-ex1',
      type: 'e2e_offline_test',
      ts: Date.now(),
      session: 'e2e-session',
    });
  });
  expect(await page.evaluate(() => (window as unknown as { __kalima: K }).__kalima.pendingCount())).toBe(1);
  await context.setOffline(false);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __kalima: K }).__kalima.pendingCount()), { timeout: 30_000 })
    .toBe(0);
  expect(dropped).toEqual([]);
});
