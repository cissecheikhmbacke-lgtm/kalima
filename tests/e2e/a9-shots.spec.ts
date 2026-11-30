// A9: the afternoon screens, light and dark, 1440x900 and 390x844, in docs/screenshots/a9-*.
// The cloud is mocked (Ask Kalima) or blocked; speech is a fake engine (dictation).
import { expect, test, type Page } from '@playwright/test';

const SIZES = [
  { w: 1440, h: 900 },
  { w: 390, h: 844 },
] as const;
const THEMES = ['light', 'dark'] as const;

const body = (text: string) => ({
  candidates: [{ index: 0, finishReason: 'STOP', content: { role: 'model', parts: [{ text }] } }],
  usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
});

async function setup(page: Page, theme: string, speech?: string) {
  await page.addInitScript((t) => localStorage.setItem('kalima.theme', t), theme);
  await page.emulateMedia({ colorScheme: theme as 'light' | 'dark' });
  await page.route(/firestore\.googleapis\.com|firebasevertexai/, (r) => r.abort());
  await page.route(/generateContent/, async (route) => {
    const req = route.request().postData() ?? '';
    const text = req.includes('Transcribe these handwritten')
      ? '3x = 20 + 5'
      : JSON.stringify({ kind: 'hint', hintLevel: 1, message: 'Look at the 5: it was added to 3x. When it moves across, what happens to its sign?', sources: ['alg-ex1'], confidence: 0.9 });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body(text)) });
  });
  if (speech)
    await page.addInitScript((p) => {
      class FakeRec {
        lang = '';
        interimResults = false;
        continuous = false;
        processLocally = false;
        onresult: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        static available = async () => 'available';
        start() {
          setTimeout(() => {
            const r = [{ transcript: p }] as unknown as { isFinal: boolean };
            r.isFinal = true;
            this.onresult?.({ resultIndex: 0, results: [r] });
            this.onend?.();
          }, 100);
        }
        stop() {}
        abort() {}
      }
      (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRec;
    }, speech);
}

const shot = (page: Page, name: string, theme: string, w: number, h: number) => page.screenshot({ path: `docs/screenshots/a9-${name}-${theme}-${w}x${h}.png` });

async function showBoard(page: Page, phone: boolean) {
  if (phone) await page.getByTestId('open-board').click();
  await expect(page.getByTestId('board')).toBeVisible({ timeout: 30_000 });
}

for (const { w, h } of SIZES)
  for (const theme of THEMES) {
    const phone = w < 760;
    test.describe(`${theme} ${w}x${h}`, () => {
      test.use({ viewport: { width: w, height: h }, hasTouch: phone });

      test('layouts', async ({ page }) => {
        await setup(page, theme);
        await page.goto('/demo/geometry');
        if (phone) {
          // One panel at a time: the geometry demo opens on the board the tutor drew.
          await expect(page.getByTestId('board')).toBeVisible({ timeout: 30_000 });
          await page.waitForTimeout(2500);
          await shot(page, 'board', theme, w, h);
          await page.getByRole('button', { name: 'Close' }).first().click();
          await expect(page.getByTestId('composer')).toBeVisible();
          await page.waitForTimeout(500);
          await shot(page, 'chat', theme, w, h);
          await page.getByTestId('from-course').first().click();
          await expect(page.getByTestId('doc-panel')).toBeVisible();
          await page.waitForTimeout(800);
          await shot(page, 'doc', theme, w, h);
          return;
        }
        await expect(page.getByTestId('composer')).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(2500);
        await shot(page, 'chat-board', theme, w, h);
        await page.getByTestId('from-course').first().click();
        await expect(page.getByTestId('doc-panel')).toBeVisible();
        await page.waitForTimeout(800);
        await shot(page, 'chat-doc', theme, w, h);
        await page.getByTestId('open-board').click();
        await expect(page.getByTestId('board')).toBeVisible();
        await page.waitForTimeout(800);
        await shot(page, 'doc-board', theme, w, h);
        {
          // Back to chat and board, then collapse the board from its splitter.
          await page.getByTestId('view-chat').click();
          if (await page.getByTestId('doc-panel').isVisible()) await page.getByTestId('view-doc').click();
          if (!(await page.getByTestId('board').isVisible())) await page.getByTestId('open-board').click();
          await expect(page.getByTestId('doc-panel')).toBeHidden();
          await expect(page.getByTestId('composer')).toBeVisible();
          await page.getByTestId('split-board').focus();
          await page.keyboard.press('Enter');
          await expect(page.getByTestId('edge-board')).toBeVisible();
          await page.getByTestId('edge-board').hover();
          await page.waitForTimeout(600);
          await shot(page, 'collapsed-board', theme, w, h);
        }
      });

      test('ask on the sheet', async ({ page }) => {
        await setup(page, theme);
        await page.goto('/demo');
        await showBoard(page, phone);
        const ink = page.getByTestId('ink-layer');
        const b = (await ink.boundingBox())!;
        await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {});
        await page.keyboard.press('p');
        const y = b.y + 38 * 2 - 10;
        for (const [x0, x1] of [
          [60, 120],
          [140, 200],
        ]) {
          await page.mouse.move(b.x + x0, y - 12);
          await page.mouse.down();
          for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + x0 + ((x1 - x0) * i) / 8, y - 12 + (i % 2) * 10);
          await page.mouse.up();
        }
        await page.keyboard.press('l');
        await page.mouse.move(b.x + 40, y - 40);
        await page.mouse.down();
        for (const [dx, dy] of [
          [230, -40],
          [230, 20],
          [40, 20],
          [40, -40],
        ])
          await page.mouse.move(b.x + dx, y + dy, { steps: 6 });
        await page.mouse.up();
        await page.getByTestId('lasso-ask').click();
        await page.getByTestId('lasso-ask-q').fill('Is this step right?');
        await shot(page, 'ask-field', theme, w, h);
        await page.getByTestId('lasso-ask-send').click();
        await expect(page.getByTestId('sheet-note')).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(4500);
        await shot(page, 'ask-on-sheet', theme, w, h);
      });

      test('dictation preview', async ({ page }) => {
        await setup(page, theme, 'the sum of 2x plus 3i for i from 1 to n');
        await page.goto('/demo');
        await expect(page.getByTestId('composer')).toBeVisible({ timeout: 30_000 });
        await page.getByRole('button', { name: 'Revision' }).click();
        await showBoard(page, phone);
        await page.getByTestId('dictate').click();
        await expect(page.getByTestId('dictation-text')).toHaveValue('Σ from i = 1 to n of (2x + 3i)');
        await page.waitForTimeout(300);
        await shot(page, 'dictation', theme, w, h);
      });

      if (!phone)
        test('composer at 400 px', async ({ page }) => {
          await setup(page, theme);
          await page.goto('/demo');
          const composer = page.getByTestId('composer');
          await expect(composer).toBeVisible({ timeout: 30_000 });
          await page.waitForTimeout(1500);
          // Drag the board splitter left until the composer is about 400 px wide.
          const cw = (await composer.boundingBox())!.width;
          const s = (await page.getByTestId('split-board').boundingBox())!;
          await page.mouse.move(s.x + s.width / 2, s.y + 300);
          await page.mouse.down();
          for (let i = 1; i <= 12; i++) await page.mouse.move(s.x + s.width / 2 - ((cw - 400) * i) / 12, s.y + 300);
          await page.mouse.up();
          await expect.poll(async () => Math.round((await composer.boundingBox())!.width)).toBeLessThanOrEqual(404);
          await shot(page, 'composer-400', theme, w, h);
        });
    });
  }
