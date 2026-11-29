// Task 18: the photo lab works through the cloud path.
import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';

test('photo lab transcribes a handwritten-style image in the cloud', async ({ page }) => {
  test.setTimeout(150_000);
  const img = 'tests/fixtures/handwritten.png';
  if (!existsSync(img)) {
    await page.goto('/dev/fonts');
    await page.setContent(`<html><head><style>@font-face{font-family:K;src:url('http://localhost:5173/fonts/Kalam-full.ttf')}</style></head>
      <body style="margin:0;background:#fffdf7;font-family:K;font-size:40px;color:#1b2a5a;padding:30px 50px;width:520px">
      <div>3x + 5 = 20</div><div>3x = 20 + 5</div><div>3x = 25</div><div>x = 25/3</div></body></html>`);
    await page.waitForTimeout(800);
    await page.locator('body').screenshot({ path: img });
  }
  await page.goto('/lab/photo');
  await page.getByTestId('photo-input').setInputFiles(img);
  await page.getByTestId('photo-cloud').click();
  const out = page.getByTestId('photo-out-cloud');
  await expect(out).toBeVisible({ timeout: 90_000 });
  console.log('transcription:\n' + (await out.innerText()));
  await expect(out).toContainText('20');
  await page.screenshot({ path: 'docs/screenshots/photo-lab-1440x900.png' });
});
