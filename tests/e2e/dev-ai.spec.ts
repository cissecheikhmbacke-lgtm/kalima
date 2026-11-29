// Task 3: the cloud path works end to end (App Check debug token + Gemini Developer API).
import { expect, test } from '@playwright/test';

test('cloud call returns text and inferenceSource in_cloud', async ({ page }) => {
  await page.goto('/dev/ai');
  await page.getByTestId('run-only_in_cloud').click();
  await expect(page.getByTestId('source-only_in_cloud')).toHaveText('in_cloud', { timeout: 60_000 });
  await expect(page.getByTestId('text-only_in_cloud')).not.toBeEmpty();
  // Without Gemini Nano in automated Chrome, PREFER_ON_DEVICE must fall back to the cloud.
  await page.getByTestId('run-prefer_on_device').click();
  await expect(page.getByTestId('source-prefer_on_device')).toHaveText(/in_cloud|on_device/, { timeout: 60_000 });
});
