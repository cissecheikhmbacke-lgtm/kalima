/*
  askSheet.ts: "Ask Kalima" on the sheet (Après-midi, A7), the parts that need no model.

  What the student circled: the text already known for the handwritten bands and typed lines
  inside the lasso (bands read before, typed lines), and the strokes still to read. Where
  the reply goes: on the free rules just under the selection, else beside it, else further
  down; 1 to 3 short lines in blue handwriting, tied to the selection by a thin bracket.
*/
import type { BoardPage, InkStroke, SheetNote } from '../../data/db';
import { ROW, bandsOf, boxOf, type Box } from './notebook';

/** Width a reply line may take on the page, in page pixels (about 34 Kalam characters). */
export const NOTE_W = 330;
export const NOTE_CHARS = 34;

export type Circled = { box: Box; known: string[]; unread: InkStroke[] };

/** The content of a lasso selection: text already read, and the strokes still to read. */
export function circledContent(page: Pick<BoardPage, 'strokes' | 'typed'>, ids: string[]): Circled {
  const set = new Set(ids);
  const sel = page.strokes.filter((s) => set.has(s.id));
  const box = boxOf(sel.flatMap((s) => s.pts));
  const known: string[] = [];
  const unread: InkStroke[] = [];
  for (const b of bandsOf(page.strokes)) {
    const mine = b.strokeIds.filter((id) => set.has(id));
    if (!mine.length) continue;
    const text = page.typed?.[b.id]?.trim();
    // A band read before counts when most of it is circled; else its circled strokes are read now.
    if (text && mine.length >= b.strokeIds.length / 2) known.push(text);
    else unread.push(...sel.filter((s) => mine.includes(s.id)));
  }
  return { box, known, unread };
}

/** 1 to 3 short lines from a reply: its board lines if it has some, else its first sentences. */
export function noteLines(message: string, sheetLines: string[] = []): string[] {
  const src = sheetLines.length ? sheetLines.join(' · ') : message;
  const words = src.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > NOTE_CHARS && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === 3) break;
    } else cur = (cur + ' ' + w).trim();
  }
  if (lines.length < 3 && cur) lines.push(cur);
  const all = words.join(' ');
  if (lines.join(' ').length < all.length) {
    // Cut at the end of a sentence when there is one; else mark the cut.
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = /[.?!]$/.test(last) ? last : last.replace(/[,;:]?$/, '…');
  }
  return lines.slice(0, 3);
}

/** Is a band of rules free of ink between x0 and x1? */
function free(strokes: InkStroke[], row: number, n: number, x0: number, x1: number): boolean {
  const top = row * ROW;
  const bottom = (row + n) * ROW;
  return !strokes.some((s) => s.tool === 'pen' && s.pts.some(([x, y]) => y > top + 2 && y < bottom - 2 && x > x0 && x < x1));
}

/** Where the reply goes: under the selection, else beside it, else lower down. */
export function placeNote(strokes: InkStroke[], box: Box, n: number, pageW: number): Pick<SheetNote, 'x' | 'row' | 'side'> {
  const x = Math.max(24, Math.min(box.left, pageW - NOTE_W - 12));
  const under = Math.ceil((box.bottom + 3) / ROW);
  if (free(strokes, under, n, x, x + NOTE_W)) return { x, row: under, side: 'under' };
  const bx = box.right + 28;
  const brow = Math.max(1, Math.floor(box.top / ROW));
  if (bx + NOTE_W * 0.8 <= pageW && free(strokes, brow, n, bx, pageW)) return { x: bx, row: brow, side: 'beside' };
  for (let r = under + 1; r < under + 40; r++) if (free(strokes, r, n, x, x + NOTE_W)) return { x, row: r, side: 'under' };
  return { x, row: under, side: 'under' };
}
