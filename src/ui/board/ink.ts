/*
  ink.ts: the student's handwriting on the board (design section 4, writing tray).

  - toPath: pointer samples → a smooth SVG path (quadratic curves through the midpoints,
    the usual trick to hide the jitter of a mouse or a finger).
  - cropInk: strokes from the pad → one board line. The strokes are cropped to their
    bounding box and given a height of 1 to 4 rows (38 px each), keeping their proportions,
    so a handwritten line sits on the rules like a typed one.
  - prettyMath: what a student types → what a teacher would write: ^2 → ², sqrt(x) → √x,
    -> → →, * → ×, " - " → " − ".
  - inkToPng: rasterises a handwritten line (for "Check my work" in the cloud).
*/
export type Pt = [number, number];
export type Stroke = { d: string; pts: Pt[] };
export type { InkLine } from '../../data/db';
import type { InkLine, InkStroke } from '../../data/db';

export const ROW = 38;

export function toPath(pts: Pt[]): string {
  if (!pts.length) return '';
  const f = (n: number) => Math.round(n * 10) / 10;
  if (pts.length < 2) return `M${f(pts[0][0])} ${f(pts[0][1])}l0.1 0`;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += `Q${f(pts[i][0])} ${f(pts[i][1])} ${f(mx)} ${f(my)}`;
  }
  const l = pts[pts.length - 1];
  return `${d}L${f(l[0])} ${f(l[1])}`;
}

export function cropInk(strokes: Stroke[], maxWidth = 380): InkLine | null {
  const all = strokes.flatMap((s) => s.pts);
  if (!all.length) return null;
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const pad = 4;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  const w = Math.max(...xs) - x0 + pad;
  const h = Math.max(...ys) - y0 + pad;
  const rows = Math.max(1, Math.min(4, Math.ceil(h / ROW)));
  const height = rows * ROW - 4;
  // Keep proportions; a very wide line is scaled down to fit the sheet.
  let shown = Math.round((w * height) / h);
  let finalRows = rows;
  if (shown > maxWidth) {
    shown = maxWidth;
    finalRows = Math.max(1, Math.min(4, Math.ceil(((h * maxWidth) / w + 4) / ROW)));
  }
  return { paths: strokes.map((s) => s.d), vb: `${Math.round(x0)} ${Math.round(y0)} ${Math.round(w)} ${Math.round(h)}`, rows: finalRows, w: shown };
}

export function prettyMath(t: string): string {
  return t
    .replace(/\^2/g, '²')
    .replace(/\^3/g, '³')
    .replace(/sqrt\(([^)]*)\)/g, '√$1')
    .replace(/->/g, '→')
    .replace(/\*/g, '×')
    .replace(/ - /g, ' − ');
}

/** PNG (base64, no prefix) of a handwritten line, dark ink on white, for the photo reading path. */
export async function inkToPng(ink: InkLine, height = 120): Promise<string> {
  const [, , w, h] = ink.vb.split(' ').map(Number);
  const scale = height / h;
  const W = Math.max(40, Math.round(w * scale)) + 40;
  const H = height + 40;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="100%" height="100%" fill="#fff"/>` +
    `<g transform="translate(20 20) scale(${scale}) translate(${-Number(ink.vb.split(' ')[0])} ${-Number(ink.vb.split(' ')[1])})">` +
    ink.paths.map((d) => `<path d="${d}" stroke="#0F1419" stroke-width="${2.6 / scale}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join('') +
    `</g></svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  c.getContext('2d')!.drawImage(img, 0, 0);
  return c.toDataURL('image/png').split(',')[1];
}

/**
 * PNG (base64, no prefix) of one handwritten band of the notebook page, dark ink on white,
 * for the photo reading path of "Check my work" in the cloud. Highlighter is left out.
 */
export async function strokesToPng(strokes: InkStroke[], height = 120): Promise<string> {
  const pen = strokes.filter((s) => s.tool === 'pen' && s.pts.length);
  const all = pen.flatMap((s) => s.pts);
  if (!all.length) throw new Error('Nothing written on this line.');
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs) - 4;
  const y0 = Math.min(...ys) - 4;
  const w = Math.max(...xs) - x0 + 4;
  const h = Math.max(...ys) - y0 + 4;
  return inkToPng({ paths: pen.map((s) => toPath(s.pts)), vb: `${x0} ${y0} ${w} ${h}`, rows: 1, w }, Math.max(height, Math.min(240, h * 2)));
}
