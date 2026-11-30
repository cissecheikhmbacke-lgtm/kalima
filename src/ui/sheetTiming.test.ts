import { describe, expect, it } from 'vitest';
import { PACE, pauseAfter, scheduleSheet, type LineInput } from './sheetTiming';
import { SPEEDS } from './sheetPrefs';

const write = (text: string, marks = 0): LineInput => ({ text, student: false, marks });
const pausesIn = (text: string) => {
  const chars = Array.from(text);
  return chars.map((_, k) => k).filter((k) => pauseAfter(chars, k)).map((k) => chars[k]);
};

describe('pauseAfter', () => {
  it('stops after "=", "→" and at the end of each term', () => {
    // "x" ends 3x, "5" ends the left side, then the "=" itself.
    expect(pausesIn('3x + 5 = 20')).toEqual(['x', '5', '=']);
    expect(pausesIn('x² − 4 → (x − 2)(x + 2)')).toEqual(['²', '4', '→', 'x', 'x']);
  });
  it('does not stop inside words or on a hyphen', () => {
    expect(pausesIn('a counter-example')).toEqual([]);
    expect(pausesIn('x - 1')).toEqual(['x']);
  });
});

describe('scheduleSheet', () => {
  it('writes about 9 characters per second with a ±20 % variation', () => {
    const text = 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz';
    const [line] = scheduleSheet([write(text)], SPEEDS.normal).lines;
    const per = 1000 / 9;
    line.ends.forEach((end, k) => {
      const d = end - line.starts[k];
      expect(d).toBeGreaterThanOrEqual(per * 0.8 - 1e-9);
      expect(d).toBeLessThanOrEqual(per * 1.2 + 1e-9);
    });
    const durations = line.ends.map((e, k) => e - line.starts[k]);
    expect(new Set(durations.map((d) => d.toFixed(3))).size).toBeGreaterThan(10);
    // On average close to 9 cps.
    expect(line.dur / text.length).toBeGreaterThan(per * 0.9);
    expect(line.dur / text.length).toBeLessThan(per * 1.1);
  });

  it('adds 120 ms after "=" and 500 ms between lines', () => {
    const { lines } = scheduleSheet([write('x = 1'), write('y')], 10);
    const [a, b] = lines;
    // "x" ends a term, "=" is a symbol: two pauses before "1".
    expect(a.starts[1] - a.ends[0]).toBeCloseTo(PACE.symbolPause, 6);
    expect(a.starts[3] - a.ends[2]).toBeCloseTo(PACE.symbolPause, 6);
    expect(a.starts[2]).toBe(a.ends[1]);
    expect(b.start - (a.start + a.dur)).toBeCloseTo(PACE.linePause, 6);
  });

  it('draws marks in 600 ms after their line, before the next line starts', () => {
    const { lines } = scheduleSheet([write('3x = 25', 2), write('x = 5')], 9);
    const [a, b] = lines;
    expect(a.marks).toHaveLength(2);
    expect(a.marks[0]).toBeGreaterThanOrEqual(a.start + a.dur);
    expect(a.marks[1] - a.marks[0]).toBeGreaterThanOrEqual(PACE.markMs);
    expect(b.start).toBeGreaterThanOrEqual(a.marks[1] + PACE.markMs + PACE.linePause);
  });

  it('shows student lines at once and chains the marks in line order', () => {
    const student = (text: string, marks = 0): LineInput => ({ text, student: true, marks });
    const { lines } = scheduleSheet([student('3x + 5 = 20'), student('3x = 20 + 5', 1), student('3x = 25', 1)], 9);
    expect(lines.every((l) => l.dur === 0 && l.start === 0)).toBe(true);
    expect(lines[1].marks[0]).toBe(PACE.feedbackStart + PACE.markGap);
    expect(lines[2].marks[0]).toBe(lines[1].marks[0] + PACE.markMs + PACE.markGap);
  });

  it('is deterministic for the same text and faster at Quick', () => {
    const lines = [write('2(x + 3) = 14'), write('x + 3 = 7')];
    expect(scheduleSheet(lines, 9)).toEqual(scheduleSheet(lines, 9));
    expect(scheduleSheet(lines, SPEEDS.quick).total).toBeLessThan(scheduleSheet(lines, SPEEDS.calm).total);
  });

  it('continues a wrapped line on the next rule with a short pause, not the line pause', () => {
    const a = scheduleSheet([{ text: 'ab', student: false, marks: 0, joinNext: true }, { text: 'cd', student: false, marks: 0 }], 10, 1);
    const b = scheduleSheet([{ text: 'ab', student: false, marks: 0 }, { text: 'cd', student: false, marks: 0 }], 10, 1);
    const endA = a.lines[0].start + a.lines[0].dur;
    expect(a.lines[1].start - endA).toBe(PACE.wrapPause);
    expect(b.lines[1].start - endA).toBe(PACE.linePause);
  });
});
