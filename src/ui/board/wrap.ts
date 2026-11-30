/*
  wrap.ts: long lines continue on the next rule (design addendum, point 3).

  A line of handwriting never shrinks and never runs off the sheet: when it is wider than
  the space between the margin and the right edge, it is cut between words into parts, and
  each part sits on its own 38 px row. The writing animation then continues from one row
  to the next. A single word longer than the row (rare: a long formula with no spaces) is
  cut between characters.

  Pure function with an injected `measure`, so the rule is unit-tested without a browser;
  the board measures with a canvas set to the Kalam font.
*/
export type Measure = (text: string) => number;

export function wrapLine(text: string, maxWidth: number, measure: Measure): string[] {
  if (!text || maxWidth <= 0 || measure(text) <= maxWidth) return [text];
  const words = text.split(/(\s+)/).filter((w) => w.length > 0);
  const parts: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur + w;
    if (measure(next.trimEnd()) <= maxWidth) {
      cur = next;
      continue;
    }
    if (cur.trim()) parts.push(cur.trimEnd());
    cur = /^\s+$/.test(w) ? '' : w;
    // One word wider than the whole row: cut it between characters.
    while (measure(cur) > maxWidth && cur.length > 1) {
      const chars = Array.from(cur);
      let n = chars.length - 1;
      while (n > 1 && measure(chars.slice(0, n).join('')) > maxWidth) n--;
      parts.push(chars.slice(0, n).join(''));
      cur = chars.slice(n).join('');
    }
  }
  if (cur.trim()) parts.push(cur.trimEnd());
  return parts.length ? parts : [text];
}

let canvas: HTMLCanvasElement | null = null;
/** Width of a text in the board's handwriting (Kalam) at a given size, in CSS pixels. */
export function kalamMeasure(size: number): Measure {
  if (typeof document === 'undefined') return (t) => t.length * size * 0.5;
  canvas ??= document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return (t) => t.length * size * 0.5;
  return (t) => {
    ctx.font = `${size}px Kalam, 'Comic Sans MS', cursive`;
    return ctx.measureText(t).width;
  };
}
