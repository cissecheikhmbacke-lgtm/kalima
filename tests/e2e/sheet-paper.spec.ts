// The Sheet: paper format (lined, 5 mm grid, plain), writing pace and click-to-finish.
// The cloud reply is mocked so the test checks the Sheet itself, not the model.
import { expect, test, type Page } from '@playwright/test';

const reply = (r: object) => ({
  candidates: [{ index: 0, finishReason: 'STOP', content: { role: 'model', parts: [{ text: JSON.stringify(r) }] } }],
  usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
});

const WORKED = reply({
  kind: 'explanation',
  message: 'Here is distributing on two examples. Then try 5(x − 2) on your own.',
  sources: ['n-distribute'],
  confidence: 0.9,
  sheet: {
    title: 'Distributing, step by step',
    lines: [
      { text: '2(x + 3) = 2·x + 2·3', kind: 'write' },
      { text: '= 2x + 6', kind: 'write' },
      { text: 'multiply each term inside the brackets', kind: 'note' },
      { text: '−3(x − 4) = −3x + 12', kind: 'write' },
      { text: 'the sign goes with each term', kind: 'note' },
    ],
  },
});

async function openWorkedExample(page: Page) {
  await page.route(/generateContent/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(WORKED) }),
  );
  await page.goto('/join?code=DEMO42');
  await page.getByTestId('join-submit').click();
  await expect(page.getByTestId('joined')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('open-class').click();
  await page.getByTestId('pack-alg-course-linear').click();
  await page.getByRole('button', { name: /Distributing/ }).click();
  await expect(page.getByTestId('sheet')).toBeVisible({ timeout: 30_000 });
}

const running = (page: Page) =>
  page.getByTestId('sheet-paper').evaluate(
    (el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
  );

test('the sheet writes at a teacher pace, a click finishes it, the paper choice is kept', async ({ page }) => {
  test.setTimeout(180_000);
  await openWorkedExample(page);
  const paper = page.getByTestId('sheet-paper');
  // The pace is a small menu next to the Pen toggle in the board toolbar.
  await page.getByTestId('sheet-speed').click();
  await expect(page.getByTestId('pace-normal')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(paper).toHaveAttribute('data-paper', 'lined');

  // About 9 characters per second: after 1.5 s the first line (20 characters) is still being written.
  await page.waitForTimeout(1500);
  await expect(paper).toHaveClass(/is-writing/);
  expect(await running(page)).toBeGreaterThan(0);
  await page.screenshot({ path: 'docs/screenshots/sheet-writing-1440x900.png' });

  // A click on the paper finishes everything at once.
  await paper.click();
  await expect(paper).toHaveClass(/is-static/);
  expect(await running(page)).toBe(0);
  await expect(paper.locator('.sheet__pen')).toHaveCount(0);

  for (const format of ['lined', 'grid', 'plain'] as const) {
    await page.getByTestId(`paper-${format}`).click();
    await expect(paper).toHaveAttribute('data-paper', format);
    await expect(page.getByTestId(`paper-${format}`)).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `docs/screenshots/sheet-${format}-1440x900.png` });
  }

  // The choice is remembered on this device, also on the landing's product board.
  await page.getByTestId('paper-grid').click();
  await page.getByTestId('sheet-speed').click();
  await page.getByTestId('pace-quick').click();
  await page.getByTestId('sheet-speed').click();
  await expect(page.getByTestId('pace-quick')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem('kalima.sheet'))) ?? '{}');
  expect(saved).toMatchObject({ paper: 'grid', speed: 'quick' });
  await page.goto('/');
  await expect(page.locator('.hero-sheet__paper')).toHaveClass(/paper--grid/);
});

test('reduced motion: the sheet appears written, with no speed setting', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWorkedExample(page);
  const paper = page.getByTestId('sheet-paper');
  await expect(paper).toHaveClass(/is-static/);
  expect(await running(page)).toBe(0);
  await expect(page.getByTestId('sheet-speed')).toHaveCount(0);
});

test('step feedback: marks are drawn one after another, then the sheet is still', async ({ page }) => {
  test.setTimeout(120_000);
  const feedback = reply({
    kind: 'step_feedback',
    message: 'Line 1 is right. Look at line 2: what happened to the + 5?',
    sources: [],
    confidence: 0.9,
    sheet: {
      title: 'Your work',
      lines: [],
      annotations: [
        { studentLine: 1, mark: 'check' },
        { studentLine: 2, mark: 'circle', note: 'look at the sign of 5' },
      ],
    },
  });
  await page.route(/generateContent/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(feedback) }),
  );
  await page.addInitScript(() => localStorage.setItem('kalima.sheet', '{"paper":"grid","speed":"normal"}'));
  await page.goto('/join?code=DEMO42');
  await page.getByTestId('join-submit').click();
  await expect(page.getByTestId('joined')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('open-class').click();
  await page.getByTestId('pack-alg-hw-linear-1').click();
  await page.getByTestId('sample-s-alg-sign').click();
  await page.getByTestId('check-work').click();
  const paper = page.getByTestId('sheet-paper');
  await expect(paper).toHaveAttribute('data-paper', 'grid');
  // Check on line 1 (0.35–0.95 s), then the circle on line 2 (1.1–1.7 s): finished by about 2 s.
  await expect(paper).toHaveClass(/is-static/, { timeout: 5000 });
  await expect(paper.locator('.sheet__mark')).toHaveCount(2);
  await page.mouse.move(0, 0);
  await page.screenshot({ path: 'docs/screenshots/sheet-feedback-grid-1440x900.png' });
});
