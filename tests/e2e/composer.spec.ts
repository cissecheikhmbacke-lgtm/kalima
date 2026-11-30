// A3: the composer adapts to its own width (container queries). From 320 to 900 px in steps
// of 20 px: the actions and the send button stay on one row, send at the right, nothing
// overflows; the labels follow the composer's width. The cloud is blocked (no model call).
import { expect, test, type Page } from '@playwright/test';

async function measure(page: Page) {
  return page.evaluate(() => {
    const form = document.querySelector('.composer') as HTMLElement;
    const row = form.querySelector('.composer__row') as HTMLElement;
    const kids = ([...row.children] as HTMLElement[]).filter((k) => k.offsetParent !== null && k.offsetHeight > 0);
    const rects = kids.map((k) => k.getBoundingClientRect());
    const send = (form.querySelector('.send-btn') as HTMLElement).getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    const act = form.querySelector('.cbtn--act') as HTMLElement;
    const shown = (sel: string) => getComputedStyle(act.querySelector(sel)!).display !== 'none';
    return {
      // The container query measures the composer's content box.
      width: form.clientWidth - parseFloat(getComputedStyle(form).paddingLeft) - parseFloat(getComputedStyle(form).paddingRight),
      outer: form.offsetWidth,
      oneRow: rects.every((r) => Math.abs(r.top + r.height / 2 - (rects[0].top + rects[0].height / 2)) < 2),
      dbg: kids.map((k, i) => k.className + ':' + Math.round(rects[i].top) + '+' + Math.round(rects[i].height)).join(' '),
      sendRight: rects.every((r) => r.right <= send.right + 0.5) && rowBox.right - send.right < 2,
      overflow: row.scrollWidth > row.clientWidth + 1 || form.scrollWidth > form.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth,
      tier: shown('.cbtn__full') ? 'full' : shown('.cbtn__short') ? 'short' : 'icon',
      names: [...form.querySelectorAll('.cbtn--act')].map((b) => b.getAttribute('aria-label')),
    };
  });
}

async function open(page: Page, path: string) {
  await page.route(/firestore\.googleapis\.com|generateContent|firebasevertexai/, (r) => r.abort());
  await page.goto(path);
  await expect(page.getByTestId('composer')).toBeVisible({ timeout: 30_000 });
}

for (const mode of ['assignment', 'revision'] as const) {
  test(`composer at every width, ${mode}`, async ({ page }) => {
    await open(page, '/demo');
    if (mode === 'revision') await page.getByTestId('mode-revision').click();
    await expect(page.getByTestId('composer')).toBeVisible();
    // The window from 320 to 900 px.
    for (let w = 320; w <= 900; w += 20) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.waitForTimeout(60);
      const m = await measure(page);
      expect(m.oneRow, `one row at ${w} ${m.dbg}`).toBe(true);
      expect(m.sendRight, `send at the right at ${w}`).toBe(true);
      expect(m.overflow, `overflow at ${w}`).toBe(false);
      expect(m.tier, `labels at window ${w}, composer ${m.width}`).toBe(m.width >= 560 ? 'full' : m.width >= 420 ? 'short' : 'icon');
      expect(m.names.every(Boolean)).toBe(true);
    }
    // The composer itself from 320 to 900 px in a wide window (it follows its width, not the window).
    await page.setViewportSize({ width: 1440, height: 900 });
    for (let w = 320; w <= 900; w += 20) {
      await page.evaluate((x) => {
        const c = document.querySelector('.ws-compose') as HTMLElement;
        c.style.maxWidth = c.style.width = `${x}px`;
        c.style.padding = '0';
      }, w);
      await page.waitForTimeout(30);
      const m = await measure(page);
      expect(m.outer).toBe(w);
      expect(m.oneRow && m.sendRight && !m.overflow, `composer ${w}`).toBe(true);
      expect(m.tier, `labels at composer ${w}`).toBe(m.width >= 560 ? 'full' : m.width >= 420 ? 'short' : 'icon');
    }
  });
}

test('the textarea grows to 6 lines, then scrolls', async ({ page }) => {
  await open(page, '/demo');
  const box = page.getByTestId('composer');
  const h0 = (await box.boundingBox())!.height;
  await box.fill('one\ntwo\nthree\nfour');
  const h4 = (await box.boundingBox())!.height;
  expect(h4).toBeGreaterThan(h0 + 20);
  await box.fill(Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n'));
  const h12 = await box.evaluate((el) => ({ h: el.clientHeight, sh: el.scrollHeight, lh: parseFloat(getComputedStyle(el).lineHeight) }));
  expect(Math.round(h12.h / h12.lh)).toBe(6);
  expect(h12.sh).toBeGreaterThan(h12.h);
});
