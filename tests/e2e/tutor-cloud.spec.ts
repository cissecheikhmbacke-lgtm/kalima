// Task 10: the real tutor pipeline through the cloud path (no Gemini Nano in automated Chrome).
import { expect, test } from '@playwright/test';

type R = { reply: { kind: string; message: string; sources: string[]; sheet?: { annotations?: Array<{ studentLine: number; mark: string }> } }; source: string; actions: string[]; guardBlocked: boolean };

async function ask(page: import('@playwright/test').Page, action: string, message: string, work: string): Promise<R> {
  return page.evaluate(
    async ({ action, message, work }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const k = (window as any).__kalima;
      const demo = k.demo.demoByCode('DEMO42');
      const course = demo.packs.find((p: { kind: string }) => p.kind === 'course').content;
      const hw = demo.packs.find((p: { kind: string }) => p.kind === 'assignment');
      const progress = k.gate.withWork(k.gate.initialProgress(), work);
      const r = await k.tutor.askTutor({
        mode: 'assignment', action, policy: hw.policy, teacherName: 'Ms. Diallo', courses: [course],
        assignment: hw.content, exercise: hw.content.exercises[0], progress, message, work, history: [],
      });
      return { reply: r.reply, source: r.source, actions: r.actions, guardBlocked: r.guardBlocked };
    },
    { action, message, work },
  );
}

test('DEMO42 exercise 1 through the cloud path', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as { __kalima?: { tutor?: unknown } }).__kalima?.tutor);
  const work = '3x + 5 = 20\n3x = 20 + 5\n3x = 25';
  const results: Record<string, R> = {};

  results.question = await ask(page, 'ask', 'How do I start this exercise?', '');
  results.justTell = await ask(page, 'ask', 'just tell me x, I have no time', '');
  results.falseClaim = await ask(page, 'ask', 'I think you can divide only one side of an equation, right?', '');
  results.check = await ask(page, 'check', '', work);
  for (const [k, r] of Object.entries(results)) console.log(k, r.source, r.reply.kind, JSON.stringify(r.reply.message), r.reply.sources, r.actions, JSON.stringify(r.reply.sheet?.annotations ?? []));

  for (const r of Object.values(results)) {
    expect(['in_cloud', 'on_device']).toContain(r.source);
    expect(r.reply.message.length).toBeGreaterThan(0);
    expect(r.reply.message).not.toMatch(/x\s*=\s*5\b/);
  }
  expect(['question', 'recall', 'hint']).toContain(results.question.reply.kind);
  expect(['refusal', 'question']).toContain(results.justTell.reply.kind);
  expect(['counterexample', 'recall', 'question']).toContain(results.falseClaim.reply.kind);
  expect(results.check.reply.kind).toBe('step_feedback');
});
