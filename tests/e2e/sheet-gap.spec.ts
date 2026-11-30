// Task 12: "Check my work" on the missing-step sample shows a gap marker on the sheet.
import { expect, test } from '@playwright/test';

test('missing step sample → gap annotation', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/join?code=DEMO42');
  await page.getByTestId('join-submit').click();
  await page.getByTestId('open-class').click();
  await page.getByTestId('pack-alg-hw-linear-1').click();
  await page.getByTestId('ex-tab-2').click();
  await page.getByTestId('sample-s-alg-gap').click();
  await page.getByTestId('check-work').click();
  await expect(page.getByTestId('tutor-msg')).toHaveCount(1, { timeout: 90_000 });
  console.log(await page.getByTestId('tutor-msg').innerText());
  await expect(page.getByTestId('sheet')).toBeVisible();
  for (const [i, t] of [[1, 150], [2, 650], [3, 1600]] as const) {
    await page.waitForTimeout(t);
    await page.screenshot({ path: `docs/screenshots/sheet-gap-${i}.png`, clip: { x: 990, y: 120, width: 450, height: 360 } });
  }
  await expect(page.locator('.sheet__gap')).toHaveCount(1);
});
