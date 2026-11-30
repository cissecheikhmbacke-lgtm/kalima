// Contrast check (WCAG 2.x) for every text/background pair Kalima uses, in the light AND the
// dark theme. Reads the token values straight from src/ui/tokens.css so it can't drift:
// the light block is `:root { ... }`, the dark one `:root[data-theme='dark'] { ... }` (it only
// overrides some tokens; the others keep their light value). Translucent tokens (rgba) are
// blended over the theme's surface first, as they are on screen. Aliases written as var() are
// skipped. Run: npm run contrast. Exit code 1 if any pair fails.
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function block(selector) {
  const i = css.indexOf(selector);
  if (i < 0) throw new Error(`tokens.css: no ${selector} block`);
  const start = css.indexOf('{', i) + 1;
  return css.slice(start, css.indexOf('\n}', start));
}
function tokens(text) {
  const out = {};
  for (const m of text.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6}|rgba?\([^)]*\))/g)) out[m[1]] = m[2];
  return out;
}
const light = tokens(block(':root {'));
const dark = { ...light, ...tokens(block(":root[data-theme='dark'] {")) };

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** [r, g, b] of a token, blended over `under` when it is translucent. */
function rgb(value, under) {
  if (value.startsWith('#')) return hex(value);
  const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number);
  const u = under ?? [255, 255, 255];
  return [r, g, b].map((c, k) => c * a + u[k] * (1 - a));
}
const lum = (c) => {
  const l = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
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
  ['heading', 'surface', 4.5, 'titles'],
  ['blue-text', 'blue-tint', 4.5, 'hint chip, Board toggle'],
  ['blue-text', 'surface', 4.5, 'links'],
  ['blue', 'surface', 3, 'blue accents and icons (large or non-text)'],
  ['on-blue', 'blue', 3, 'blue pill buttons: 4.2:1 in light (the brand blue of the spec: AA for large text, noted in DESIGN_REPORT.md)'],
  ['on-blue', 'blue-hover', 4.5, 'blue pill buttons on hover'],
  ['on-fill-dark', 'fill-dark', 4.5, 'dark-filled buttons, selected pills, toasts'],
  ['surface', 'night', 4.5, 'text on night banners (white in light; the dark surface value is not used as text, see below)'],
  ['student-ink', 'paper-bg', 4.5, 'handwriting of the student on the board'],
  ['tutor-ink', 'paper-bg', 3, 'tutor handwriting (23 px, large text)'],
  ['tutor-note', 'paper-bg', 3, "tutor's side notes on the board (18 px)"],
  ['success-text', 'success-tint', 4.5, 'success chip'],
  ['warning', 'warning-tint', 4.5, 'warning chip'],
  ['danger', 'danger-tint', 4.5, 'error chip'],
  ['danger', 'surface', 4.5, 'error text'],
  ['ink-4', 'surface', 2, 'line numbers, decorative only (never body text)'],
];
// Night banners keep white text in both themes, so in dark the pair is white on night.
const darkOnly = { surface: { night: '#ffffff' } };

let fail = 0;
for (const [name, t, theme] of [
  ['Light', light, 'light'],
  ['Dark', dark, 'dark'],
]) {
  console.log(`\n${name} theme`);
  const surface = rgb(t.surface);
  for (const [fg, bg, min, note] of pairs) {
    const fgValue = theme === 'dark' && darkOnly[fg]?.[bg] ? darkOnly[fg][bg] : t[fg];
    if (!fgValue || !t[bg]) {
      console.log(`SKIP  ${fg} on ${bg} (not a literal color)`);
      continue;
    }
    // A translucent background sits on the surface; a translucent text sits on its background.
    const b = rgb(t[bg], surface);
    const r = ratio(rgb(fgValue, b), b);
    const ok = r >= min;
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  (min ${min})  ${fg} on ${bg}  · ${note}`);
  }
}
console.log(fail ? `\n${fail} pair(s) fail.` : '\nAll pairs pass WCAG AA, in both themes.');
process.exit(fail ? 1 : 0);
