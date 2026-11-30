// The student never sees the tutor's internal words (extract, source, sourceIndex, pack, context).
import { describe, expect, it } from 'vitest';
import { studentWording } from './wording';

describe('studentWording', () => {
  it('rewrites the Gemini Nano reply that said "The extract suggests"', () => {
    expect(studentWording("The extract suggests it's easier to remove the + 5 first.")).toBe(
      "Your teacher's notes suggest it's easier to remove the + 5 first.",
    );
  });

  it('rewrites "the extracts" and keeps a plural verb as it is', () => {
    expect(studentWording('As the extracts show, divide both sides by 3.')).toBe("As your teacher's notes show, divide both sides by 3.");
  });

  it('fixes the verb after a singular extract', () => {
    expect(studentWording('This extract is about slopes.')).toBe("Your teacher's notes are about slopes.");
    expect(studentWording("The extract doesn't cover that.")).toBe("Your teacher's notes don't cover that.");
  });

  it('rewrites numbered extracts and drops citation numbers', () => {
    expect(studentWording('In extract 2, the sign changes.')).toBe("In your teacher's notes, the sign changes.");
    expect(studentWording('Look at the extract [1] again.')).toBe("Look at your teacher's notes again.");
    expect(studentWording('Move the 5 across [2].')).toBe('Move the 5 across.');
  });

  it('removes sourceIndex and rewrites pack, context and source', () => {
    expect(studentWording('Use the rule (sourceIndex: 1).')).toBe('Use the rule.');
    expect(studentWording('The pack explains it.')).toBe('The course explains it.');
    expect(studentWording('According to the provided context, a² + b² = c².')).toBe('According to the course, a² + b² = c².');
    expect(studentWording('The sources do not cover this.')).toBe("Your teacher's notes do not cover this.");
    expect(studentWording('The source says so.')).toBe('The course says so.');
  });

  it('leaves ordinary tutor text alone', () => {
    const t = 'What undoes × 3 ? Write 3x = 15, then divide both sides.';
    expect(studentWording(t)).toBe(t);
  });
});
