// Renders the PNG icons (favicon, PWA icons) from the B3 mark in public/favicon.svg.
// The maskable icon centres the mark on #EAF2FE inside the 80 % safe zone.
// node scripts/icons.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const svg = readFileSync('public/favicon.svg', 'utf8');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
async function render(size, file, { maskable = false } = {}) {
  const inner = maskable ? Math.round(size * 0.56) : size;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;display:grid;place-items:center;width:${size}px;height:${size}px;background:${maskable ? '#EAF2FE' : 'transparent'}">` +
      `<div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body></html>`,
  );
  await page.screenshot({ path: `public/brand/${file}`, omitBackground: !maskable });
  console.log('icon', file);
}
await render(192, 'kalima-icon-192.png');
await render(512, 'kalima-icon-512.png');
await render(512, 'kalima-icon-maskable-512.png', { maskable: true });
await render(32, 'favicon-32.png');
await browser.close();
