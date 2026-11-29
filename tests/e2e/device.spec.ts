// Task 4: device chip and panel in automated Chrome (no Gemini Nano there).
import { expect, test } from '@playwright/test';

test('device chip shows a cloud state and the panel explains it', async ({ page }) => {
  await page.goto('/dev/ui');
  const chip = page.getByTestId('device-chip');
  await expect(chip).toHaveText(/Cloud only on this device|On-device tutor ready|Downloading/);
  await chip.click();
  await expect(page.getByTestId('device-panel')).toBeVisible();
  await expect(page.getByText('Chrome built-in AI (LanguageModel)')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'docs/screenshots/device-panel-1440x900.png' });
});

test('offline state shows on the chip', async ({ page, context }) => {
  await page.goto('/dev/ui');
  await context.setOffline(true);
  await expect(page.getByTestId('device-chip')).toHaveText(/Offline|On-device tutor ready/);
  await context.setOffline(false);
});
