// A7: "Ask Kalima" on a lasso selection. The cloud model is mocked: it reads the circled
// handwriting, then the tutor replies; the reply is written on the sheet next to the
// selection with a bracket, the chat shows "Asked on the board", Undo removes the reply.
import { expect, test, type Page } from '@playwright/test';

const body = (text: string) => ({
  candidates: [{ index: 0, finishReason: 'STOP', content: { role: 'model', parts: [{ text }] } }],
  usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
});

async function mock(page: Page) {
  await page.route(/firestore\.googleapis\.com/, (r) => r.abort());
  await page.route(/generateContent/, async (route) => {
    const req = route.request().postData() ?? '';
    const text = req.includes('Transcribe these handwritten')
      ? '3x = 20 + 5'
      : JSON.stringify({ kind: 'hint', hintLevel: 1, message: 'Look at the 5: it was added to 3x. When it moves across, what happens to its sign?', sources: ['alg-ex1'], confidence: 0.9 });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body(text)) });
  });
}

async function writeAndCircle(page: Page) {
  await expect(page.getByTestId('board')).toBeVisible({ timeout: 30_000 });
  const ink = page.getByTestId('ink-layer');
  const b = (await ink.boundingBox())!;
  // Tool keys (a second click on the Pen button would open its options instead).
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('p');
  // Two short handwritten strokes on the second rule.
  const y = b.y + 38 * 2 - 10;
  for (const [x0, x1] of [[60, 120], [140, 200]]) {
    await page.mouse.move(b.x + x0, y - 12);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + x0 + ((x1 - x0) * i) / 8, y - 12 + (i % 2) * 10);
    await page.mouse.up();
  }
  await expect(ink).toHaveAttribute('aria-label', /: [12] lines?/);
  await page.keyboard.press('l');
  await page.mouse.move(b.x + 40, y - 40);
  await page.mouse.down();
  for (const [dx, dy] of [[230, -40], [230, 20], [40, 20], [40, -40]]) await page.mouse.move(b.x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('lasso-bar')).toBeVisible();
}

test('Ask Kalima reads the circled work and writes its reply on the sheet', async ({ page }) => {
  await mock(page);
  await page.goto('/demo');
  await writeAndCircle(page);
  await page.getByTestId('lasso-ask').click();
  await page.getByTestId('lasso-ask-q').fill('Is this step right?');
  await page.getByTestId('lasso-ask-send').click();
  const note = page.getByTestId('sheet-note');
  await expect(note).toBeVisible({ timeout: 20_000 });
  await expect(note).toHaveAttribute('aria-label', /sign/);
  expect(await note.locator('.sheet-note__line').count()).toBeLessThanOrEqual(3);
  await expect(note.locator('.sheet-note__bracket path')).toHaveCount(1);
  await page.waitForTimeout(4500);
  await page.screenshot({ path: 'docs/screenshots/ask-on-sheet-light-1440x900.png' });
  await expect(page.getByTestId('board-ask')).toContainText('Is this step right?');
  await expect(page.getByTestId('board-reply')).toContainText('sign');
  // Undo removes the reply from the sheet.
  await page.getByTestId('undo').click();
  await expect(note).toHaveCount(0);
});

test('offline: Kalima asks the student to type what was circled', async ({ page, context }) => {
  await mock(page);
  await page.goto('/demo');
  await writeAndCircle(page);
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByTestId('lasso-ask').click();
  await page.getByTestId('lasso-ask-send').click();
  await expect(page.getByTestId('lasso-ask-typed')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('lasso-ask-typed').fill('3x = 20 + 5');
  await page.getByTestId('lasso-ask-send').click();
  await expect(page.getByTestId('sheet-note')).toBeVisible({ timeout: 20_000 });
  await context.setOffline(false);
});
