// Task 19: the hosted URL works for the DEMO42 assignment flow in cloud mode
// (production build: App Check with reCAPTCHA, no debug token).
//   BASE_URL=https://kalima-13fde.web.app npx playwright test hosted
import { expect, test } from '@playwright/test';

test('hosted: join DEMO42 and get step feedback from the cloud', async ({ page }) => {
  test.skip(!process.env.BASE_URL?.startsWith('https://'), 'hosted only');
  test.setTimeout(180_000);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Hints, not answers/ })).toBeVisible();
  await page.goto('/join?code=DEMO42');
  await page.getByTestId('join-submit').click();
  await page.getByTestId('open-class').click();
  await page.getByTestId('pack-alg-hw-linear-1').click();
  await page.getByTestId('sample-s-alg-sign').click();
  await page.getByTestId('check-work').click();
  const msg = page.getByTestId('tutor-msg');
  await expect(msg).toHaveCount(1, { timeout: 90_000 });
  console.log(await msg.innerText());
  await expect(msg).not.toHaveClass(/msg--error/);
  await expect(page.getByTestId('inference-chip')).toHaveText('Cloud');
});
