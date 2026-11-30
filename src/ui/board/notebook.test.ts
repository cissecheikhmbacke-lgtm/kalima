import { describe, expect, it } from 'vitest';
import type { InkStroke } from '../../data/db';
import { ROW, bandsOf, effortText, inkEndRow, pageHasWork, pageRows, studentLines, workText } from './notebook';

let n = 0;
/** A short horizontal stroke written on content row `row` (0 = the rule under the header). */
function word(row: number, x: number, ts = ++n, tool: InkStroke['tool'] = 'pen'): InkStroke {
  const base = (row + 2) * ROW - 6; // just above the rule of that row
  return { id: `k${ts}-${x}-${row}`, pts: [[x, base - 14], [x + 10, base], [x + 20, base - 10]], color: 'ink', width: 2.6, tool, ts };
}

describe('notebook page', () => {
  it('groups strokes into lines by rule band', () => {
    const strokes = [word(0, 20), word(0, 60), word(2, 20)];
    const bands = bandsOf(strokes);
    expect(bands).toHaveLength(2);
    expect(bands[0].strokeIds).toHaveLength(2);
    expect(bands[1].band).toBe(3);
  });

  it('keeps a band id while its strokes stay the same', () => {
    const strokes = [word(0, 20, 1), word(0, 60, 2)];
    expect(bandsOf(strokes)[0].id).toBe(bandsOf([...strokes].reverse())[0].id);
    expect(bandsOf([...strokes, word(0, 90, 3)])[0].id).not.toBe(bandsOf(strokes)[0].id);
  });

  it('merges the bands a tall stroke covers (a fraction)', () => {
    const tall: InkStroke = { id: 'bar', pts: [[20, ROW * 1.3], [24, ROW * 2.9]], color: 'ink', width: 2.6, tool: 'pen', ts: 5 };
    expect(bandsOf([word(0, 60), word(1, 60), tall])).toHaveLength(1);
  });

  it('puts the next row under the ink written before it, not over it', () => {
    const strokes = [word(0, 20, 10), word(3, 20, 20)];
    expect(inkEndRow(strokes, 5)).toBe(0); // nothing written yet
    expect(inkEndRow(strokes, 15)).toBe(1); // under the first line
    expect(inkEndRow(strokes)).toBe(4);
  });

  it('ignores the highlighter for space and for lines', () => {
    const strokes = [word(5, 20, 1, 'highlighter')];
    expect(inkEndRow(strokes)).toBe(0);
    expect(bandsOf(strokes)).toEqual([]);
    expect(pageHasWork({ entries: [], strokes })).toBe(false);
  });

  it('reads typed lines and handwritten bands in order, with what each band says once read', () => {
    const strokes = [word(1, 20, 2000)];
    const band = bandsOf(strokes)[0];
    const page = { entries: [{ id: 'a', text: '3x + 5 = 20', ts: 1000 }], strokes, typed: {} as Record<string, string> };
    const lines = studentLines(page);
    expect(lines.map((l) => l.kind)).toEqual(['entry', 'band']);
    expect(lines[1].unread).toBe(true);
    expect(effortText(lines)).toBe('3x + 5 = 20\n(handwritten line)');
    page.typed[band.id] = '3x = 15';
    expect(workText(studentLines(page))).toBe('3x + 5 = 20\n3x = 15');
  });

  it('grows the page ten rules at a time', () => {
    expect(pageRows(0)).toBe(16);
    expect(pageRows(14)).toBe(20);
    expect(pageRows(17)).toBe(30);
  });
});
