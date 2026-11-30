// A5: the exercises are tabs at the top of the chat column (sticky under the header), the
// statement has its own card: 3 lines, then "Show more". The cloud is blocked.
import { expect, test } from '@playwright/test';

test('exercise tabs and the statement card', async ({ page }) => {
  await page.route(/firestore\.googleapis\.com|generateContent|firebasevertexai/, (r) => r.abort());
  await page.goto('/demo');
  await expect(page.getByTestId('composer')).toBeVisible({ timeout: 30_000 });
  const tabs = page.getByRole('tablist', { name: 'Exercises' });
  await expect(tabs.getByRole('tab')).toHaveCount(3);
  await expect(tabs.getByRole('tab', { selected: true })).toContainText('Two steps');
  // Keyboard: the arrow keys move to the next exercise.
  await tabs.getByRole('tab', { selected: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab', { selected: true })).toContainText('Brackets');
  await expect(tabs.getByRole('tab', { selected: true })).toBeFocused();
  // The tabs stay under the header while the thread scrolls (they are outside it).
  const y0 = (await tabs.boundingBox())!.y;
  await page.locator('.ws-thread').evaluate((el) => el.scrollBy(0, 400));
  expect((await tabs.boundingBox())!.y).toBe(y0);
  // A long statement (Phone plan, on a phone) is cut at 3 lines with "Show more".
  await page.getByTestId('open-board').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('ex-tab-3').click();
  const card = page.getByTestId('statement');
  await expect(card.getByTestId('statement-more')).toBeVisible({ timeout: 15_000 });
  const h = (await card.locator('.statement').boundingBox())!.height;
  expect(h).toBeLessThan(80);
  await card.getByTestId('statement-more').click();
  await expect(card.getByTestId('statement-more')).toHaveText('Show less');
  expect((await card.locator('.statement').boundingBox())!.height).toBeGreaterThan(h + 12);
});
