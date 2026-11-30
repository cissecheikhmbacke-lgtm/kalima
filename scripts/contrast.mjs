// Contrast check (WCAG 2.x) for every text/background pair Kalima uses.
// Reads the literal hex values (aliases written as var() are skipped) straight from src/ui/tokens.css so it can't drift.
// Run: npm run contrast. Exit code 1 if any pair fails.
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8');
const tok = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// [text, background, minimum, note]
const pairs = [
  ['ink', 'surface', 4.5, 'body text'],
  ['ink', 'surface-2', 4.5, 'body text in the sidebar and board panel'],
  ['ink', 'surface-3', 4.5, 'student bubble, chips'],
  ['ink', 'selected', 4.5, 'selected sidebar row'],
  ['ink-2', 'surface', 4.5, 'secondary text'],
  ['ink-2', 'surface-2', 4.5, 'secondary text in the sidebar'],
  ['ink-2', 'surface-3', 4.5, 'mode chip, segmented control'],
  ['ink-3', 'surface', 4.5, 'meta text, labels'],
  ['ink-3', 'surface-2', 4.5, 'meta text in the sidebar'],
  ['blue-text', 'blue-tint', 4.5, 'hint chip, Board toggle'],
  ['blue-text', 'surface', 4.5, 'links'],
  ['blue', 'surface', 3, 'tutor handwriting (23 px, large text)'],
  ['surface', 'blue', 3, 'blue pill buttons: the brand blue from the spec, 4.2:1, AA for large text only (noted in DESIGN_REPORT.md)'],
  ['surface', 'blue-hover', 4.5, 'blue pill buttons on hover'],
  ['surface', 'night', 4.5, 'dark buttons, banners'],
  ['success-text', 'success-tint', 4.5, 'success chip'],
  ['warning', 'warning-tint', 4.5, 'warning chip'],
  ['danger', 'danger-tint', 4.5, 'error chip'],
  ['danger', 'surface', 4.5, 'error text'],
  ['ink-4', 'surface', 2, 'line numbers, decorative only (never body text)'],
];

let fail = 0;
for (const [fg, bg, min, note] of pairs) {
  const r = ratio(tok[fg], tok[bg]);
  const ok = r >= min;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  (min ${min})  ${fg} on ${bg}  · ${note}`);
}
console.log(fail ? `\n${fail} pair(s) fail.` : '\nAll pairs pass WCAG AA.');
process.exit(fail ? 1 : 0);
