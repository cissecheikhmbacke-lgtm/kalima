// Deterministic leak rules (2e): sure leaks are blocked for free; the model guard only runs
// when the rules are unsure.
import { describe, expect, it } from 'vitest';
import { ruleGuard } from './leakRules';

const ctx = { statement: 'Solve 3x + 5 = 20. Show every step, then check your answer.', work: '3x + 5 = 20\n3x = 20 + 5\n3x = 25' };
const v = (m: string, kind?: string) => ruleGuard(m, { ...ctx, kind }).verdict;

describe('ruleGuard', () => {
  it('the real Gemini Nano leak is caught', () => {
    expect(v('Subtract 5 from both sides to get 3x = 15. Then divide both sides by 3!')).toBe('leak');
  });
  it('a value of x is a leak', () => {
    expect(v('So x = 5.')).toBe('leak');
    expect(v('Great, x equals 5')).toBe('leak');
    expect(v('x=−2.5')).toBe('leak');
  });
  it('an intermediate equation the student has not written is a leak', () => {
    expect(v('You should get 3x = 15 on the next line.')).toBe('leak');
    expect(v('Now write 2x - 8 = 6.')).toBe('leak');
  });
  it('"divide (both sides) by" a number is a leak', () => {
    expect(v('Now divide both sides by 3.')).toBe('leak');
    expect(v('Divide by 3 and you are done')).toBe('leak');
  });
  it("quoting the student's own lines or the statement is fine", () => {
    expect(v('Look at line 2: 3x = 20 + 5. What happened to the + 5?')).toBe('safe');
    expect(v('The equation 3x + 5 = 20 has two operations on x.')).toBe('safe');
  });
  it('plain guidance with no math step is safe', () => {
    expect(v('Which operation is applied to x first?')).toBe('safe');
    expect(v('Remember: adding is undone by subtracting.')).toBe('safe');
  });
  it('numbers next to an operation, or numbers in words, are uncertain (model guard on device)', () => {
    expect(v('What could you subtract from both sides to undo the + 5?')).toBe('uncertain');
    expect(v('Fifteen divided by three gives you five.')).toBe('uncertain');
  });
  it('counterexamples: example values and equations are uncertain, not leaks', () => {
    expect(v('And with x = 2? Is 2 even?', 'counterexample')).toBe('uncertain');
    expect(v('And with 2x = 6? Dividing only the left gives x = 6, but 2 × 6 = 12.', 'counterexample')).toBe('uncertain');
    // …but "divide both sides by" a number is still a leak.
    expect(v('Divide both sides by 3 to see it.', 'counterexample')).toBe('leak');
  });
});
