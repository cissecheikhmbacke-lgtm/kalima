// A8: spoken math to notation, 30 phrases, no model.
import { describe, expect, it } from 'vitest';
import { parseSpokenMath } from './spokenMath';

const CASES: [string, string][] = [
  ['the sum of 2x plus 3i for i from 1 to n', 'Σ from i = 1 to n of (2x + 3i)'],
  ['x squared plus 4 equals 13', 'x² + 4 = 13'],
  ['square root of 25', '√25'],
  ['H2 plus O2 gives H2O', 'H₂ + O₂ → H₂O'],
  ['2 H2 plus O2 gives 2 H2O', '2 H₂ + O₂ → 2 H₂O'],
  ['CO2 plus H2O gives H2CO3', 'CO₂ + H₂O → H₂CO₃'],
  ['x cubed minus 1', 'x³ − 1'],
  ['2 to the power of 10', '2¹⁰'],
  ['x to the power of n', 'xⁿ'],
  ['e to the power of x', 'eˣ'],
  ['3x plus 5 equals 20', '3x + 5 = 20'],
  ['3 x plus 5 equals 20', '3x + 5 = 20'],
  ['two x minus six equals ten', '2x − 6 = 10'],
  ['a squared plus b squared equals c squared', 'a² + b² = c²'],
  ['x sub 1 plus x sub 2', 'x₁ + x₂'],
  ['6 times 7', '6 × 7'],
  ['30 divided by 1.5', '30 / 1.5'],
  ['1 over 2', '1 / 2'],
  ['pi r squared', 'π r²'],
  ['theta equals 30', 'θ = 30'],
  ['alpha plus beta', 'α + β'],
  ['2 open bracket x minus 3 close bracket equals 10', '2 (x − 3) = 10'],
  ['integral from 0 to 1 of x squared dx', '∫ from 0 to 1 of x² dx'],
  ['the sum of i for i from 1 to 10', 'Σ from i = 1 to 10 of (i)'],
  ['twenty five plus seventeen', '25 + 17'],
  ['three point five times two', '3.5 × 2'],
  ['v equals d over t', 'v = d / t'],
  ['F equals m times a', 'f = m × a'],
  ['square root of x plus 1', '√x + 1'],
  ['NaCl gives Na plus Cl', 'NaCl → Na + Cl'],
];

describe('spoken math (A8)', () => {
  it.each(CASES)('%s', (said, want) => {
    const r = parseSpokenMath(said);
    expect(r.text).toBe(want);
    expect(r.sure).toBe(true);
  });
  it('is unsure when words are left, so the tutor model is asked', () => {
    expect(parseSpokenMath('the derivative of the area of a circle').sure).toBe(false);
    expect(parseSpokenMath('').sure).toBe(false);
  });
});
