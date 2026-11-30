// Long board lines wrap onto the next rule instead of shrinking or overflowing.
import { describe, expect, it } from 'vitest';
import { wrapLine } from './wrap';

// A monospaced stand-in for Kalam: every character is 10 px wide.
const mono = (t: string) => Array.from(t).length * 10;

describe('wrapLine', () => {
  it('keeps a short line on one row', () => {
    expect(wrapLine('3x + 5 = 20', 300, mono)).toEqual(['3x + 5 = 20']);
  });
  it('cuts a long note between words, one part per row, none wider than the row', () => {
    const note = 'multiply each term inside the brackets by the number in front';
    const parts = wrapLine(note, 200, mono);
    expect(parts.length).toBeGreaterThan(2);
    for (const p of parts) expect(mono(p)).toBeLessThanOrEqual(200);
    expect(parts.join(' ')).toBe(note);
  });
  it('cuts a word longer than the row between characters', () => {
    const parts = wrapLine('abcdefghijklmnopqrstuvwxyz', 100, mono);
    expect(parts).toEqual(['abcdefghij', 'klmnopqrst', 'uvwxyz']);
  });
  it('never returns an empty list', () => {
    expect(wrapLine('', 100, mono)).toEqual(['']);
    expect(wrapLine('x', 0, mono)).toEqual(['x']);
  });
});
