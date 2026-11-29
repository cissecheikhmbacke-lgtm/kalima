// Tasks 8-9: after one online visit, the app and the joined class load with the network off.
// Runs against the production build (the service worker only exists there):
//   npm run build && npm run preview   then   BASE_URL=http://localhost:4173 npx playwright test offline
import { expect, test } from '@playwright/test';

test('join DEMO42 online, then reload the class offline', async ({ page, context }) => {
  test.skip(!process.env.BASE_URL, 'needs the production preview (BASE_URL)');
  await page.goto('/join?code=DEMO42');
  await page.getByTestId('join-submit').click();
  await expect(page.getByTestId('joined')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('open-class').click();
  await expect(page.getByTestId('ready-offline')).toBeVisible();
  // Wait for the service worker to take control so the shell is cached.
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 30_000 });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Algebra 1 · Period 3' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('pack-alg-hw-linear-1')).toBeVisible();
  await expect(page.getByTestId('device-chip')).toHaveText(/Offline|On-device/);
  await page.screenshot({ path: 'docs/screenshots/offline-home-1440x900.png' });

  // A fresh navigation to another route also works offline (SPA fallback from the SW).
  await page.goto('/join');
  await expect(page.getByRole('heading', { name: 'Join your class' })).toBeVisible();
  await context.setOffline(false);
});
