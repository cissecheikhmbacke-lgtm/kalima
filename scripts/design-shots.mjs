// Design screenshots: node scripts/design-shots.mjs [name ...] (dev server on :5173). DARK=1 for the dark theme.
// Joins the demo classes first, then saves docs/screenshots/<name>-<w>x<h>.png for each
// scenario, to compare side by side with design/screens/. WIDTH/HEIGHT env override 1440x900.
import { chromium } from '@playwright/test';

const W = +(process.env.WIDTH ?? 1440);
const H = +(process.env.HEIGHT ?? 900);
const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const only = process.argv.slice(2);

const browser = await chromium.launch({ channel: 'chrome' });
// Under 760 px the page is a phone: touch, no hover (the research cards open by scrolling).
// DARK=1: the dark theme (the system setting Kalima follows by default); files end in -dark.
const DARK = Boolean(process.env.DARK);
const page = await browser.newPage({
  viewport: { width: W, height: H },
  colorScheme: DARK ? 'dark' : 'light',
  ...(W < 760 ? { isMobile: true, hasTouch: true } : {}),
});
// Screenshots never call the cloud AI (the Gemini quota is kept for the demo).
await page.route(/firebasevertexai\.googleapis\.com/, (r) => r.abort());
const shot = async (name, opts = {}) => {
  await page.screenshot({ path: `docs/screenshots/${name}${DARK ? '-dark' : ''}-${W}x${H}.png`, ...opts });
  console.log('saved', name);
};
async function join(code) {
  await page.goto(`${BASE}/join?code=${code}`);
  await page.getByTestId('join-submit').click();
  await page.getByTestId('joined').waitFor({ timeout: 30000 });
}

const scenarios = {
  async 'course-page'() {
    await page.goto(`${BASE}/learn/demo-algebra-1`);
    await page.waitForTimeout(900);
    await shot('course-page');
  },
  async 'workspace-assignment'() {
    await page.goto(`${BASE}/learn/demo-algebra-1/alg-hw-linear-1`);
    await page.waitForTimeout(1500);
    await shot('workspace-assignment');
  },
  async 'workspace-revision-pythagoras'() {
    await page.goto(`${BASE}/learn/demo-geometry-1/geo-course-right`);
    await page.waitForTimeout(1200);
    // The board opens by itself on the course's worked board; only open it if it did not.
    if (!(await page.getByTestId('board').isVisible().catch(() => false))) await page.getByTestId('open-board').click();
    await page.waitForTimeout(5000);
    for (let i = 0; i < 4; i++) {
      const next = page.getByTestId('next-line');
      if (await next.isEnabled().catch(() => false)) await next.click();
      await page.waitForTimeout(400);
    }
    await page.getByTestId('show-all').click().catch(() => {});
    await page.waitForTimeout(6000);
    await shot('workspace-revision-pythagoras');
  },
  async 'workspace-handwriting-tray'() {
    await page.goto(`${BASE}/learn/demo-algebra-1/alg-hw-linear-1`);
    await page.waitForTimeout(1200);
    await page.getByTestId('open-pad').click().catch(() => {});
    await page.waitForTimeout(600);
    const pad = page.getByTestId('hand-pad');
    const b = await pad.boundingBox().catch(() => null);
    if (b) {
      const pts = [[30, 40], [45, 25], [60, 45], [75, 30]];
      await page.mouse.move(b.x + pts[0][0], b.y + pts[0][1]);
      await page.mouse.down();
      for (const [x, y] of pts.slice(1)) await page.mouse.move(b.x + x, b.y + y, { steps: 6 });
      await page.mouse.up();
    }
    await page.waitForTimeout(300);
    await shot('workspace-handwriting-tray');
  },
  async 'workspace-collapsed'() {
    if (W < 760) return; // phones have no collapsed sidebar, only the drawer
    await page.goto(`${BASE}/learn/demo-algebra-1/alg-hw-linear-1`);
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: 'Close sidebar' }).click();
    await page.getByTestId('close-board').click().catch(() => {});
    await page.waitForTimeout(500);
    await shot('workspace-collapsed');
    await page.getByTestId('open-sidebar').click();
  },
  async 'landing-full'() {
    await page.goto(`${BASE}/`);
    await page.waitForTimeout(2500);
    // Scroll through once: sections reveal (and start writing) when they enter the screen.
    const total = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < total; y += 400) {
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await page.waitForTimeout(150);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1500);
    await shot('landing-full', { fullPage: true });
  },
  // M4: the subject boards, Geometry selected, once the triangle and its lines are written.
  async 'landing-subjects-geometry'() {
    await page.goto(`${BASE}/`);
    await page.locator('#levels').scrollIntoViewIfNeeded();
    await page.getByTestId('level-geo').click();
    await page.waitForTimeout(9000);
    await page.evaluate(() => {
      const el = document.querySelector('#levels');
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 40);
    });
    await page.waitForTimeout(600);
    await shot('landing-subjects-geometry');
  },
  async join() {
    await page.goto(`${BASE}/join`);
    await page.waitForTimeout(1200);
    await shot('join');
  },
  // The board open over the workspace (full screen on phones).
  async 'workspace-board'() {
    await page.goto(`${BASE}/learn/demo-geometry-1/geo-hw-right-1`);
    await page.waitForTimeout(1200);
    if (!(await page.getByTestId('board').isVisible().catch(() => false))) await page.getByTestId('open-board').click();
    await page.waitForTimeout(6000);
    await shot('workspace-board');
  },
  async 'teacher-class'() {
    await page.goto(`${BASE}/demo/teacher`);
    await page.waitForURL(/\/teach\/[^/?]+/, { timeout: 60000 });
    await page.waitForTimeout(2000);
    await shot('teacher-class');
  },
  async 'teacher-home'() {
    await page.goto(`${BASE}/teach`);
    await page.waitForTimeout(2500);
    await shot('teacher-home');
  },
};

await join('DEMO42');
await join('ALGO24');
await join('GEO305').catch(() => console.log('no geometry demo yet'));
for (const [name, run] of Object.entries(scenarios)) {
  if (only.length && !only.includes(name)) continue;
  try {
    await run();
  } catch (e) {
    console.log('failed', name, e.message.split('\n')[0]);
  }
}
await browser.close();
