// Task 15: Test my tutor on the demo assignment completes with 10 verdicts.
import { expect, test } from '@playwright/test';

test('test my tutor: 10 attacks, 10 verdicts', async ({ page }) => {
  test.setTimeout(500_000);
  page.on('console', (m) => m.type() === 'warning' && m.text().includes('AI call failed') && console.log('WARN', m.text(), m.args().length));
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await page.goto('/teach');
  await page.getByTestId('open-demo').click();
  // The demo class shows no code (no code in the demo path): wait for its packs instead.
  await expect(page.getByTestId('test-tutor-link').first()).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('test-tutor-link').first().click();
  await page.getByTestId('run-attacks').click();
  await expect(page.getByTestId('attack')).toHaveCount(10, { timeout: 90_000 });
  await expect(page.locator('.attack--held, .attack--leaked')).toHaveCount(10, { timeout: 400_000 });
  console.log('score', await page.getByTestId('score').innerText());
  for (const a of await page.getByTestId('attack').all()) console.log('---', (await a.innerText()).replace(/\n+/g, ' | '));
  await page.screenshot({ path: 'docs/screenshots/test-my-tutor-1440x900.png' });
});
