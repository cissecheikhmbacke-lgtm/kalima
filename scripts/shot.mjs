// Screenshot helper: node scripts/shot.mjs <path> <name> [width] [height]
// Saves docs/screenshots/<name>-<w>x<h>.png from the dev server using installed Chrome.
import { chromium } from '@playwright/test';
const [, , path = '/', name = 'shot', w = '1440', h = '900'] = process.argv;
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
await page.goto('http://localhost:5173' + path, { waitUntil: 'load' });
await page.waitForTimeout(+(process.env.WAIT ?? 1500));
await page.screenshot({ path: `docs/screenshots/${name}-${w}x${h}.png`, fullPage: process.env.FULL === '1' });
await browser.close();
console.log('saved', name);
