/*
  mathFormat.ts: turns ASCII math into the plain math a student writes by hand.
  "x^2 - 4 = 0" → "x² − 4 = 0", "sqrt(9)" → "√9", "->" → "→", "3*x" → "3×x".
  Never LaTeX: Gemini Nano is unreliable with it and students don't read it.
*/

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  n: 'ⁿ',
};

/** A token is "math" if it has a digit or is a single letter (a variable like x). */
function isMathToken(tok: string): boolean {
  return /\d/.test(tok) || /^[a-zA-Z]$/.test(tok);
}

export function plainMath(input: string): string {
  let s = input;
  // Strip stray LaTeX the model might still produce.
  s = s.replace(/\\\(|\\\)|\\\[|\\\]|\$\$?/g, '');
  s = s.replace(/\\times/g, '×').replace(/\\cdot/g, '·').replace(/\\div/g, '÷');
  s = s.replace(/\\sqrt\{([^}]*)\}/g, 'sqrt($1)');
  s = s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)');
  s = s.replace(/\\le(q)?\b/g, '≤').replace(/\\ge(q)?\b/g, '≥').replace(/\\neq?\b/g, '≠');
  s = s.replace(/\\to\b|\\rightarrow\b/g, '→');
  // Arrows and comparisons.
  s = s.replace(/=>/g, '⇒').replace(/->/g, '→').replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠');
  // Powers: x^2, (x+1)^3, n^n.
  s = s.replace(/\^\{?([0-9n])\}?/g, (_, d: string) => SUPERSCRIPTS[d] ?? `^${d}`);
  // Square roots: sqrt(9) → √9 when simple, √(x + 1) otherwise.
  s = s.replace(/sqrt\(([^()]*)\)/g, (_, inner: string) => (/^[\w.²³]+$/.test(inner) ? `√${inner}` : `√(${inner})`));
  // "2 x 6" written with the letter x between two numbers means times.
  s = s.replace(/(\d|\))\s+x\s+(?=[a-z\d(])/g, '$1 × ');
  // Multiplication star.
  s = s.replace(/\s*\*\s*/g, (m) => (m.includes(' ') ? ' × ' : '×'));
  // Minus signs vs hyphens: a "-" is a minus when it sits between math, not inside a word.
  s = s.replace(/(^|[^\w])-(?=[\s\d(a-zA-Z√])/g, '$1−');
  s = s.replace(/([A-Za-z0-9]+|\))-(?=[\s\d(a-zA-Z√])/g, (m, before: string) =>
    before === ')' || isMathToken(before) ? `${before}−` : m,
  );
  return s;
}
