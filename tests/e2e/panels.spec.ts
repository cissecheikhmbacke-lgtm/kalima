// A4: panels collapse by dragging, like Claude, and come back from a slim edge at their last
// width. Keyboard: arrows past the end close, Enter toggles. The cloud is blocked.
import { expect, test, type Locator, type Page } from '@playwright/test';

async function open(page: Page) {
  await page.route(/firestore\.googleapis\.com|generateContent|firebasevertexai/, (r) => r.abort());
  await page.goto('/demo');
  await expect(page.getByTestId('board')).toBeVisible({ timeout: 30_000 });
}
async function drag(page: Page, handle: Locator, dx: number) {
  const b = (await handle.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 300);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(b.x + b.width / 2 + (dx * i) / 12, b.y + 300);
  await page.mouse.up();
}

test('dragging closes the board, the chat or the sidebar; the edge brings them back', async ({ page }) => {
  await open(page);
  const board = page.getByTestId('board');
  const w0 = (await board.boundingBox())!.width;
  // Far right: the board would get under 360 px.
  await drag(page, page.getByTestId('split-board'), 400);
  await expect(board).toBeHidden();
  await expect(page.getByTestId('edge-board')).toBeVisible();
  expect((await page.getByTestId('edge-board').boundingBox())!.width).toBe(16);
  await page.getByTestId('edge-board').click();
  await expect(board).toBeVisible();
  expect(Math.abs((await board.boundingBox())!.width - w0)).toBeLessThan(2);
  // Far left: the chat would get under 380 px.
  await drag(page, page.getByTestId('split-board'), -700);
  await expect(page.getByTestId('composer')).toBeHidden();
  await expect(page.getByTestId('edge-chat')).toBeVisible();
  await page.getByTestId('edge-chat').click();
  await expect(page.getByTestId('composer')).toBeVisible();
  expect(Math.abs((await board.boundingBox())!.width - w0)).toBeLessThan(2);
  // The sidebar, dragged under 200 px.
  await drag(page, page.getByTestId('split-sidebar'), -120);
  await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeHidden();
  await page.getByTestId('edge-sidebar').click();
  await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeVisible();
});

test('keyboard: Enter toggles the board, arrows past the end close it', async ({ page }) => {
  await open(page);
  await page.getByTestId('split-board').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('board')).toBeHidden();
  await expect(page.getByTestId('edge-board')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('board')).toBeVisible();
  await page.getByTestId('split-board').focus();
  for (let i = 0; i < 12 && (await page.getByTestId('board').isVisible()); i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('board')).toBeHidden();
  await expect(page.getByTestId('edge-board')).toBeFocused();
});
