// Quick screenshot helper: node scripts/shot.mjs <path> <out.png> [width] [height] [theme] [js-to-run]
import { chromium } from '@playwright/test';
const [, , path, out, w = '1440', h = '900', theme = 'light', js = ''] = process.argv;
const b = await chromium.launch({ channel: 'chrome' });
const touch = Number(w) < 760;
const ctx = await b.newContext({ viewport: { width: Number(w), height: Number(h) }, colorScheme: theme, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.route(/firestore\.googleapis\.com|generateContent|firebasevertexai/, (r) => r.abort());
await p.addInitScript((t) => localStorage.setItem('kalima.theme', t), theme);
await p.goto('http://localhost:5173/' + path);
await p.waitForTimeout(2500);
if (js) { await p.evaluate(js); await p.waitForTimeout(1500); }
await p.screenshot({ path: out });
await b.close();
