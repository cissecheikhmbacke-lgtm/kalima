import { describe, expect, it } from 'vitest';
import type { InkStroke } from '../../data/db';
import { circledContent, noteLines, placeNote, NOTE_CHARS } from './askSheet';
import { ROW, bandsOf } from './notebook';

const st = (id: string, x: number, y: number, w = 60): InkStroke => ({ id, pts: [[x, y - 14], [x + w, y]], color: 'ink', width: 2.4, tool: 'pen', ts: 1 });

describe('Ask Kalima on the sheet (A7)', () => {
  const a = st('a', 40, 2 * ROW - 6);
  const b = st('b', 40, 3 * ROW - 6);
  it('uses the text already read and reads only the rest', () => {
    const band = bandsOf([a, b]).find((x) => x.strokeIds.includes('a'))!;
    const c = circledContent({ strokes: [a, b], typed: { [band.id]: '2x + 3 = 11' } }, ['a', 'b']);
    expect(c.known).toEqual(['2x + 3 = 11']);
    expect(c.unread.map((s) => s.id)).toEqual(['b']);
  });
  it('writes 1 to 3 short lines', () => {
    expect(noteLines('Good start.')).toEqual(['Good start.']);
    const long = noteLines('Look at the sign of 5 when it moves to the other side. Adding becomes subtracting, so check line 2 again before you go on to the next step of the exercise.');
    expect(long.length).toBe(3);
    for (const l of long) expect(l.length).toBeLessThanOrEqual(NOTE_CHARS + 1);
    expect(noteLines('x', ['a² + b² = c²', 'what is c?'])[0]).toContain('a² + b² = c²');
  });
  it('goes under the selection, beside it when the rules under are taken', () => {
    const box = { left: 40, right: 100, top: 2 * ROW - 20, bottom: 2 * ROW - 6 };
    expect(placeNote([a], box, 2, 600)).toMatchObject({ row: 2, side: 'under' });
    const under = st('u', 60, 3 * ROW - 6);
    expect(placeNote([a, under], box, 2, 600).side).toBe('beside');
    expect(placeNote([a, under], box, 2, 380)).toMatchObject({ side: 'under', row: 3 });
  });
});
