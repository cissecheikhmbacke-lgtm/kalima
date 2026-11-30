// A8: dictation into the board. The speech engine is a fake: it "hears" a phrase, the
// spoken-math parser turns it into notation, the preview writes it on the next free rule.
import { expect, test, type Page } from '@playwright/test';

async function fakeSpeech(page: Page, phrase: string, local = 'available') {
  await page.addInitScript(
    ([p, l]) => {
      class FakeRec {
        lang = '';
        interimResults = false;
        continuous = false;
        processLocally = false;
        onresult: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        static available = async () => l;
        static install = async () => true;
        start() {
          (window as unknown as { __local: boolean }).__local = this.processLocally;
          setTimeout(() => {
            const r = [{ transcript: p }] as unknown as { isFinal: boolean };
            r.isFinal = true;
            this.onresult?.({ resultIndex: 0, results: [r] });
            this.onend?.();
          }, 150);
        }
        stop() {}
        abort() {}
      }
      (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRec;
    },
    [phrase, local],
  );
  await page.route(/firestore\.googleapis\.com|generateContent|firebasevertexai/, (r) => r.abort());
}

async function openRevision(page: Page) {
  await page.goto('/demo');
  await expect(page.getByTestId('board')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Revision' }).click();
}

test('dictation previews notation and Enter writes it on the board (on-device speech)', async ({ page }) => {
  await fakeSpeech(page, 'x squared plus 4 equals 13');
  await openRevision(page);
  await page.getByTestId('dictate').click();
  const text = page.getByTestId('dictation-text');
  await expect(text).toHaveValue('x² + 4 = 13');
  expect(await page.evaluate(() => (window as unknown as { __local: boolean }).__local)).toBe(true);
  await page.screenshot({ path: 'docs/screenshots/dictation-preview-light-1440x900.png' });
  await text.press('Enter');
  await expect(page.getByTestId('dictation-preview')).toHaveCount(0);
  await expect(page.getByTestId('board')).toContainText('x² + 4 = 13');
});

test('the preview is editable and Esc cancels', async ({ page }) => {
  await fakeSpeech(page, 'H2 plus O2 gives H2O');
  await openRevision(page);
  await page.getByTestId('dictate').click();
  const text = page.getByTestId('dictation-text');
  await expect(text).toHaveValue('H₂ + O₂ → H₂O');
  await text.press('Escape');
  await expect(page.getByTestId('dictation-preview')).toHaveCount(0);
  await expect(page.getByTestId('board')).not.toContainText('H₂O');
});

test('offline without on-device speech: dictation says it needs the internet', async ({ page, context }) => {
  await fakeSpeech(page, 'x', 'unavailable');
  await openRevision(page);
  await context.setOffline(true);
  await page.getByTestId('dictate').click();
  await expect(page.getByTestId('dictation-error')).toContainText('Dictation needs the internet on this computer');
  await context.setOffline(false);
});

test('in Assignment the mic is off unless the teacher allows dictation', async ({ page }) => {
  await fakeSpeech(page, 'x');
  await page.goto('/demo');
  await expect(page.getByTestId('board')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('dictate')).toBeDisabled();
  await expect(page.getByTestId('dictate')).toHaveAttribute('aria-label', 'Dictation is off during assignments');
});
