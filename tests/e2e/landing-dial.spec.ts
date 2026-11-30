// W1: the landing's subject dial. Infinite, turns by itself (paused on hover), wheel, keys,
// click, buttons, the active subject announced; the board writes the lines; reduced motion
// keeps it still. Screenshots of the section at 1440 and 390 px in docs/screenshots.
import { expect, test, type Page } from '@playwright/test';

const active = (page: Page) => page.getByTestId('subject-dial').getAttribute('data-active');

async function openSection(page: Page) {
  await page.goto('/');
  await page.locator('#levels').scrollIntoViewIfNeeded();
  await page.locator('#levels').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(page.getByTestId('subject-dial')).toBeVisible();
}

test('the dial loops forever and answers to buttons, wheel, keys and clicks', async ({ page }) => {
  await openSection(page);
  const dial = page.getByTestId('subject-dial');
  await dial.hover(); // paused while hovered
  expect(await active(page)).toBe('geometry');
  // Twelve steps forward come back to the same subject (after Proofs comes Algebra).
  for (let i = 0; i < 12; i++) await page.getByTestId('dial-next').click();
  expect(await active(page)).toBe('geometry');
  await page.getByTestId('dial-prev').click();
  await page.getByTestId('dial-prev').click();
  expect(await active(page)).toBe('proofs');
  await page.getByTestId('dial-next').click();
  expect(await active(page)).toBe('algebra');
  // Wheel: one step per notch.
  await page.getByTestId('dial-track').hover();
  await page.mouse.wheel(0, 100);
  await expect.poll(() => active(page)).toBe('geometry');
  await page.waitForTimeout(450);
  // Keys.
  await page.getByTestId('dial-track').focus();
  await page.keyboard.press('ArrowDown');
  expect(await active(page)).toBe('physics');
  await expect(page.getByTestId('dial-live')).toHaveText('Physics, High school');
  await expect(page.getByRole('option', { name: /Physics/ })).toHaveAttribute('aria-selected', 'true');
  // Click a neighbour.
  await page.getByTestId('dial-chemistry').click();
  expect(await active(page)).toBe('chemistry');
  // The cards change after the curves, then the board writes the two lines.
  await expect(page.getByTestId('dial-exercise')).toContainText('Balance H₂ + O₂ → H₂O');
  await expect(page.getByTestId('dial-board')).toContainText('Count the O atoms first');
  // Physics draws its figure.
  await page.getByTestId('dial-prev').click();
  await expect(page.getByTestId('dial-board').getByTestId('board-figure')).toBeVisible();
});

test('it turns by itself every 5 s, and not while hovered', async ({ page }) => {
  await openSection(page);
  await page.mouse.move(5, 5);
  const a = await active(page);
  await expect.poll(() => active(page), { timeout: 8000 }).not.toBe(a);
  await page.getByTestId('subject-dial').hover();
  const b = await active(page);
  await page.waitForTimeout(6000);
  expect(await active(page)).toBe(b);
});

test('reduced motion: no auto-turn, content changes at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSection(page);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(6000);
  expect(await active(page)).toBe('geometry');
  await page.getByTestId('dial-next').click();
  await expect(page.getByTestId('dial-exercise')).toContainText('cyclist', { timeout: 300 });
});

for (const [w, h, theme] of [
  [1440, 900, 'light'],
  [390, 844, 'light'],
  [1440, 900, 'dark'],
  [390, 844, 'dark'],
] as const) {
  test(`screenshot ${w} ${theme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w < 760, isMobile: w < 760 });
    const page = await ctx.newPage();
    await page.addInitScript((t) => localStorage.setItem('kalima.theme', t), theme);
    await openSection(page);
    if (w < 760) await page.locator('#levels').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.getByTestId('dial-track').focus(); // stop the auto-turn for a steady picture
    await expect(page.getByTestId('dial-board')).toContainText('3² + 4² = c²', { timeout: 15_000 });
    await page.waitForTimeout(2600);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(w);
    await page.screenshot({ path: `docs/screenshots/landing-dial-${theme}-${w}x${h}.png` });
    await ctx.close();
  });
}
