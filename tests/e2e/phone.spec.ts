// M9: every page fits a phone. At 360 and 390 px wide, nothing is wider than the screen
// (scrollWidth === clientWidth), and no element sticks out, except inside a row that is meant
// to scroll sideways (subject tabs, class tabs). The cloud AI is blocked: this test never
// calls Gemini (Firestore is used only to open the demo teacher class).
import { expect, test, type Page } from '@playwright/test';

async function overflow(page: Page) {
  return page.evaluate(() => {
    const d = document.documentElement;
    const vw = d.clientWidth;
    const inScroller = (e: Element) => {
      for (let p = e.parentElement; p; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true;
      }
      return false;
    };
    const out = [...document.querySelectorAll('body *')]
      .filter((e) => {
        const b = e.getBoundingClientRect();
        if (!b.width || getComputedStyle(e).position === 'fixed') return false;
        return (b.right > vw + 1 || b.left < -1) && !inScroller(e);
      })
      .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} → ${Math.round(e.getBoundingClientRect().right)}`);
    return { scrollWidth: d.scrollWidth, clientWidth: vw, out: out.slice(0, 5) };
  });
}

for (const width of [390, 360]) {
  test(`every route fits a ${width} px phone`, async ({ browser }) => {
    test.setTimeout(180_000);
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.route(/firebasevertexai\.googleapis\.com/, (r) => r.abort());

    // The demo classes: the student ones are bundled; the teacher one is created in Firestore.
    await page.goto('/demo/geometry');
    await page.waitForURL(/\/learn\//);
    await page.goto('/demo');
    await page.waitForURL(/\/learn\//);
    await page.goto('/demo/teacher');
    await page.waitForURL(/\/teach\/[^/?]+/, { timeout: 60_000 });
    const teacherClass = new URL(page.url()).pathname;

    const routes = [
      '/',
      '/join',
      '/learn/demo-algebra-1',
      '/learn/demo-algebra-1/alg-hw-linear-1',
      '/learn/demo-geometry-1/geo-hw-right-1',
      '/learn/demo-algebra-1/alg-course-linear',
      '/teach',
      teacherClass,
    ];
    for (const path of routes) {
      await page.goto(path);
      await page.waitForTimeout(1500);
      const r = await overflow(page);
      expect(r.out, `${path} at ${width} px`).toEqual([]);
      expect(r.scrollWidth, `${path} at ${width} px`).toBe(r.clientWidth);
    }
    // The workspace with the board open (full screen on phones).
    await page.goto('/learn/demo-algebra-1/alg-hw-linear-1');
    await page.getByTestId('open-board').click();
    await expect(page.getByTestId('close-board')).toBeVisible();
    const b = await overflow(page);
    expect(b.out, 'board open').toEqual([]);
    await ctx.close();
  });
}
