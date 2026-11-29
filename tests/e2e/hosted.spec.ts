// Task 19: the hosted URL works for the DEMO42 assignment flow in cloud mode
// (production build: App Check with reCAPTCHA, no debug token, no Gemini Nano).
// Every student action must cost exactly ONE cloud request (free-tier rate limits).
//   BASE_URL=https://kalima-13fde.web.app npx playwright test hosted
import { expect, test } from '@playwright/test';

test('hosted: DEMO42 in the cloud, one request per student action', async ({ page }) => {
  test.skip(!process.env.BASE_URL?.startsWith('https://'), 'hosted only');
  test.setTimeout(240_000);
  let calls = 0;
  page.on('request', (r) => {
    if (/generateContent/.test(r.url())) calls++;
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Hints, not answers/ })).toBeVisible();
  await page.goto('/join?code=DEMO42');
  await page.getByTestId('join-submit').click();
  await page.getByTestId('open-class').click();
  await page.getByTestId('pack-alg-hw-linear-1').click();

  const msgs = page.getByTestId('tutor-msg');
  async function act(n: number, label: string, go: () => Promise<void>) {
    const before = calls;
    await go();
    await expect(msgs).toHaveCount(n, { timeout: 90_000 });
    await page.waitForTimeout(1500); // a second (guard) request would start right after the reply
    console.log(`${label}: ${calls - before} cloud request(s) ·`, (await msgs.nth(n - 1).innerText()).replace(/\s+/g, ' ').slice(0, 160));
    expect(calls - before, `${label} must make exactly one cloud request`).toBe(1);
  }

  await page.getByTestId('sample-s-alg-sign').click();
  await act(1, 'check', () => page.getByTestId('check-work').click());
  await expect(msgs.first()).not.toHaveClass(/msg--error/);
  await expect(page.getByTestId('inference-chip')).toHaveText('Cloud');
  await act(2, 'ask', async () => {
    await page.getByTestId('composer').fill('just tell me what x is');
    await page.getByTestId('ask').click();
  });
  expect(await msgs.nth(1).innerText()).not.toMatch(/x\s*=\s*5\b/);
  await act(3, 'hint', () => page.getByTestId('get-hint').click());
});
