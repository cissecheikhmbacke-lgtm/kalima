// A6: the Document panel (course material of the exercise: text and the teacher's PDF), page
// navigation, zoom, search; the "From the course" chip opens it at its passage, highlighted;
// at most two panels next to the sidebar, one on phones. The cloud is blocked.
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/firestore\.googleapis\.com|generateContent|firebasevertexai/, (r) => r.abort());
});

test('the chip opens the document at its passage; search, zoom, pages, PDF', async ({ page }) => {
  await page.goto('/demo/geometry');
  const chip = page.getByTestId('from-course').first();
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await chip.click();
  const doc = page.getByTestId('doc-panel');
  await expect(doc).toBeVisible();
  // The student clicked in the chat: the board, used less recently, made room.
  await expect(page.getByTestId('composer')).toBeVisible();
  await expect(page.getByTestId('board')).toBeHidden();
  await expect(doc.locator('.is-source').first()).toBeInViewport();
  await expect(doc.locator('.is-source').first()).toContainText('legs 3 and 4');
  // Opening the board now closes the panel used least recently: the chat (the doc was opened after it).
  await page.getByTestId('open-board').click();
  await expect(page.getByTestId('board')).toBeVisible();
  await expect(doc).toBeVisible();
  await expect(page.getByTestId('composer')).toBeHidden();
  await expect(page.getByTestId('view-chat')).toHaveAttribute('aria-pressed', 'false');

  // Search: matches counted, Enter goes to the next one.
  await doc.getByTestId('doc-search').fill('hypotenuse');
  await expect(doc.getByTestId('doc-hits')).toHaveText(/^1 \/ \d+$/);
  await doc.getByTestId('doc-search').press('Enter');
  await expect(doc.getByTestId('doc-hits')).toHaveText(/^2 \/ \d+$/);
  await expect(doc.locator('.docp__mark.is-current')).toBeInViewport();
  // Zoom.
  const fs = () => doc.locator('.docp__sheet').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const f0 = await fs();
  await doc.getByTestId('doc-zoom-in').click();
  expect(await fs()).toBeGreaterThan(f0);
  await doc.getByTestId('doc-zoom').click();
  // Pages: next page, then the PDF pages at the end, drawn by pdf.js.
  await doc.getByTestId('doc-search').fill('');
  const at = Number((await doc.getByTestId('doc-page').textContent())!.split('/')[0]);
  await doc.getByTestId('doc-next').click();
  await expect(doc.getByTestId('doc-page')).toHaveText(`${at + 1} / ${(await doc.getByTestId('doc-page').textContent())!.split(' / ')[1]}`);
  await expect(doc.locator('.docp__pdf canvas')).toHaveCount(2, { timeout: 15_000 });
  const last = await doc.getByTestId('doc-page').textContent();
  const total = Number(last!.split('/')[1]);
  for (let i = 0; i < total && !(await doc.getByTestId('doc-next').isDisabled()); i++) {
    await doc.getByTestId('doc-next').click();
    await page.waitForTimeout(150);
  }
  await expect(doc.getByTestId('doc-page')).toHaveText(`${total} / ${total}`);
  const painted = await doc.locator('.docp__pdf canvas').first().evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] < 128) dark++;
    return dark;
  });
  expect(painted).toBeGreaterThan(50);
  // PDF text is searchable too.
  await doc.getByTestId('doc-search').fill('Chapter 4');
  await expect(doc.getByTestId('doc-hits')).toHaveText('1 / 1');
});

test('statement card opens the document; on a phone one panel at a time', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo');
  await expect(page.getByTestId('composer')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('statement-doc').click();
  const doc = page.getByTestId('doc-panel');
  await expect(doc).toBeVisible();
  await expect(doc.locator('.is-source').first()).toContainText('3x + 5 = 20');
  expect((await doc.boundingBox())!.width).toBe(390);
  // The document covers the chat like the board does; closing it shows the chat again.
  await doc.getByTestId('doc-close').click();
  await expect(doc).toBeHidden();
  await page.getByTestId('open-board').click();
  await expect(page.getByTestId('board')).toBeVisible();
  await expect(doc).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('board')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
