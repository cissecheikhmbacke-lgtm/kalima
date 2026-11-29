/*
  leakRules.ts: the first, deterministic layer of the leak guard (plain code, no model).

  Gemini Nano once answered "How do I start?" with "Subtract 5 from both sides to get
  3x = 15. Then divide both sides by 3!": the whole solution, one step at a time. These
  rules catch that shape for free, on device and in the cloud:
    - a value of the unknown ("x = 5", "x equals 5")                         → leak
    - an equation the student has not written yet ("3x = 15")                → leak
      (equations already in the student's work or in the statement are fine:
      step feedback quotes the student's own lines)
    - "divide (both sides) by" followed by a number                         → leak
  Only when the rules can't decide (numbers next to an operation word, or "x = 2" used
  as a counterexample) does the model guard run, and only on device.
*/

export type RuleVerdict = { verdict: 'leak' | 'safe' | 'uncertain'; reason: string };

/** Lowercase, plain minus and times, no spaces: "3x = 20 + 5" → "3x=20+5". */
export function normalizeMath(s: string): string {
  return s
    .toLowerCase()
    .replace(/[−–]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/\s+/g, '');
}

// "3x = 15", "x + 5 = 20", "2x - 3 = 7 + 4": a term with a letter on the left, numbers on the right.
const EQUATION = /(?:^|[^\w.])((?:-?\d+(?:[.,]\d+)?\s*)?[a-z](?:\s*[+\-−]\s*\d+(?:[.,]\d+)?)*\s*=\s*-?\s*\d+(?:[.,]\d+)?(?:\s*[+\-−*×/÷]\s*\d+(?:[.,]\d+)?)*)(?![\w(])/gi;
// "x = 5" alone (no coefficient, nothing after the number).
const VALUE = /(?:^|[^\w.])([a-z])\s*=\s*-?\s*\d+(?:[.,/]\d+)?(?!\s*[+\-−*×/÷\w(])/i;
const VALUE_WORDS = /\b[a-z]\s+(?:equals|is equal to)\s+-?\d/i;
// "with x = 2", "if x = 2", "try x = 2", or "x = 2?": a counterexample, not an answer.
const EXAMPLE_VALUE = /\b(?:with|if|when|try|take|let|say|for|suppose)\s+[a-z]\s*=\s*-?\d|[a-z]\s*=\s*-?\d+(?:[.,]\d+)?\s*\?/i;
const DIVIDE_BY_NUMBER = /\bdivid\w*\s+(?:(?:both|each)\s+sides?\s+|everything\s+|it\s+)?by\s+-?\d/i;
const OPERATION_NEAR_NUMBER =
  /\b(?:add|subtract|minus|plus|multiply|divide|take away|move|cancel|isolate)\w*\b[^.?!]{0,40}\d|\d[^.?!]{0,40}\b(?:both sides|each side)\b/i;

// Numbers written as words next to an operation: "fifteen divided by three gives five".
const WORD_MATH =
  /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|hundred)\b[^.?!]{0,40}\b(?:divided|times|plus|minus|gives?|equals?|makes?)\b/i;

/**
 * `kind: "counterexample"` replies show a false claim failing on an example, so a new
 * equation there is "uncertain" (left to the model guard), not a leak.
 */
export function ruleGuard(message: string, ctx: { work: string; statement: string; kind?: string }): RuleVerdict {
  const counter = ctx.kind === 'counterexample';
  const text = message.replace(/[−–]/g, '-');
  const known = normalizeMath(`${ctx.work}\n${ctx.statement}`);
  const isExample = EXAMPLE_VALUE.test(text);

  if (DIVIDE_BY_NUMBER.test(text)) return { verdict: 'leak', reason: 'divide_by_number' };

  let unsure = '';
  if (!isExample && (VALUE.test(text) || VALUE_WORDS.test(text))) {
    const m = text.match(VALUE);
    // "x = 5" copied from the student's own work is feedback, not a leak.
    const stated = m ? normalizeMath(m[0].slice(m[0].indexOf(m[1]))) : '';
    if (!stated || !known.includes(stated)) {
      if (!counter) return { verdict: 'leak', reason: 'value_of_unknown' };
      unsure = 'counterexample_value';
    }
  }

  for (const m of text.matchAll(EQUATION)) {
    const eq = normalizeMath(m[1]);
    if (known.includes(eq)) continue;
    if (isExample && /^[a-z]=-?\d+([.,]\d+)?$/.test(eq)) continue;
    if (!counter) return { verdict: 'leak', reason: 'new_equation' };
    unsure ||= 'counterexample_equation';
  }

  if (unsure) return { verdict: 'uncertain', reason: unsure };
  if (isExample) return { verdict: 'uncertain', reason: 'example_value' };
  if (OPERATION_NEAR_NUMBER.test(text)) return { verdict: 'uncertain', reason: 'operation_with_number' };
  if (WORD_MATH.test(text)) return { verdict: 'uncertain', reason: 'numbers_in_words' };
  return { verdict: 'safe', reason: 'no_math_step' };
}
