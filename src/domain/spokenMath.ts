/*
  spokenMath.ts: spoken math to board notation, without a model (Après-midi, A8).

  "x squared plus 4 equals 13" → "x² + 4 = 13", "square root of 25" → "√25",
  "H2 plus O2 gives H2O" → "H₂ + O₂ → H₂O", "the sum of 2x plus 3i for i from 1 to n" →
  "Σ from i = 1 to n of (2x + 3i)". Deterministic and offline: number words, operators,
  powers, roots, subscripts, brackets, Greek letters, sums, integrals and chemical formulas.

  `sure` is false when words are left that the parser does not know: the board then asks
  the tutor model for the notation only, and the student can still edit the preview.
*/

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', '-': '⁻', '−': '⁻', '+': '⁺' };
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', n: 'ₙ', i: 'ᵢ', x: 'ₓ', '+': '₊', '-': '₋' };
const sup = (s: string) => ([...s].every((c) => SUP[c]) ? [...s].map((c) => SUP[c]).join('') : `^(${s})`);
const sub = (s: string) => ([...s].every((c) => SUB[c]) ? [...s].map((c) => SUB[c]).join('') : `_${s}`);

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** "twenty five" → "25", "hundred" → "100"; other words are left alone. */
function numberWords(s: string): string {
  s = s.replace(new RegExp(`\\b(${TENS.slice(2).join('|')})[ -](${UNITS.slice(1, 10).join('|')})\\b`, 'g'), (_, t: string, u: string) => String(TENS.indexOf(t) * 10 + UNITS.indexOf(u)));
  s = s.replace(new RegExp(`\\b(${TENS.slice(2).join('|')})\\b`, 'g'), (t) => String(TENS.indexOf(t) * 10));
  s = s.replace(new RegExp(`\\b(${UNITS.join('|')})\\b`, 'g'), (u) => String(UNITS.indexOf(u)));
  s = s.replace(/\b(?:a |one )?hundred\b/g, '100').replace(/\b(?:a |one )?thousand\b/g, '1000');
  s = s.replace(/\b(\d+) point (\d+)\b/g, '$1.$2').replace(/\bhalf\b/g, '1/2');
  return s;
}

/** A chemical formula as spoken or written by the recognizer: H2O, CO2, NaCl, 2H2. */
const FORMULA = /^(\d*)((?:[A-Z][a-z]?\d*){1,6})$/;
const ELEMENTS = new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Fe Cu Zn Ag Au Br I Mn Pb Sn Hg'.split(' '));
function formula(tok: string): string | null {
  const m = FORMULA.exec(tok);
  if (!m) return null;
  const parts = m[2].match(/[A-Z][a-z]?\d*/g) ?? [];
  if (!parts.every((p) => ELEMENTS.has(p.replace(/\d+/g, '')))) return null;
  // A lone capital letter with no digit (A, B, C) is a variable or a point, not a formula.
  if (parts.length === 1 && !/\d/.test(m[2]) && !/^[A-Z][a-z]$/.test(m[2])) return null;
  return m[1] + m[2].replace(/\d+/g, (d) => sub(d));
}

const KNOWN = new Set(['dx', 'dy', 'dt', 'sin', 'cos', 'tan', 'log', 'ln', 'lim', 'mod', 'and']);

export type Spoken = { text: string; sure: boolean };

export function parseSpokenMath(input: string): Spoken {
  let raw = input.trim().replace(/[.?!,;]+$/g, '').replace(/\s+/g, ' ');
  if (!raw) return { text: '', sure: false };
  // Chemical formulas keep their case; everything else is read in lower case.
  const keep: string[] = [];
  raw = raw
    .split(' ')
    .map((t) => {
      const f = formula(t);
      if (f === null) return t.toLowerCase();
      keep.push(f);
      return `@${keep.length - 1}@`;
    })
    .join(' ');
  const out = expr(raw);
  const text = out.text.replace(/@(\d+)@/g, (_, i: string) => keep[Number(i)]);
  return { text, sure: out.sure };
}

function expr(s0: string): Spoken {
  let s = ` ${numberWords(s0)} `;
  // Articles go, but "a" stays when it is a variable ("a squared", "m times a").
  s = s.replace(/ (?:the|an|of the) (?=\S)/g, ' ').replace(/ a (?!(?:squared|cubed|plus|minus|times|equals?|is|to|sub|over|divided|multiplied)\b)(?=[a-z])/g, ' ');
  // Sums and integrals first: their parts are parsed on their own.
  const sum = /^ ?sum (?:of )?(.+?) for (\w) (?:from|equals|=|going from) (\S+) (?:to|up to) (\S+) ?$/.exec(s);
  if (sum) {
    const body = expr(sum[1]);
    return { text: `Σ from ${sum[2]} = ${sum[3]} to ${sum[4]} of (${body.text})`, sure: body.sure };
  }
  const int = /^ ?integral (?:from (\S+) to (\S+) )?(?:of )?(.+?)(?: d ?([a-z]))? ?$/.exec(s);
  if (int) {
    const body = expr(int[3]);
    const d = int[4] ? ` d${int[4]}` : '';
    return { text: int[1] ? `∫ from ${int[1]} to ${int[2]} of ${body.text}${d}` : `∫ ${body.text}${d}`, sure: body.sure };
  }
  const rules: [RegExp, string | ((...m: string[]) => string)][] = [
    [/ (?:open|left) (?:bracket|parenthesis|paren) /g, ' ( '],
    [/ (?:close|closed|right) (?:bracket|parenthesis|paren) /g, ' ) '],
    [/ (?:is )?(?:equal to|equals|equal) /g, ' = '],
    [/ is (?=\S)/g, ' = '],
    [/ (?:gives|yields|produces|forms|reacts to give|react to give|makes) /g, ' → '],
    [/ (?:plus|and then add) /g, ' + '],
    [/ minus /g, ' − '],
    [/ (?:times|multiplied by) /g, ' × '],
    [/ (?:divided by|over) /g, ' / '],
    [/ (?:square root|root) (?:of )?(\S+) /g, (_, a: string) => ` √${a} `],
    [/ cube root (?:of )?(\S+) /g, (_, a: string) => ` ∛${a} `],
    [/ (\S+) squared /g, (_, a: string) => ` ${a}² `],
    [/ (\S+) cubed /g, (_, a: string) => ` ${a}³ `],
    [/ (\S+) (?:raised )?to (?:the )?power (?:of )?(\S+) /g, (_, a: string, b: string) => ` ${a}${sup(b)} `],
    [/ (\S+) to the (\d+|n)(?:st|nd|rd|th)?(?: power)? /g, (_, a: string, b: string) => ` ${a}${sup(b)} `],
    [/ (\w) sub (\w+) /g, (_, a: string, b: string) => ` ${a}${sub(b)} `],
    [/ ex /g, ' x '],
    [/ pi /g, ' π '],
    [/ theta /g, ' θ '],
    [/ alpha /g, ' α '],
    [/ beta /g, ' β '],
    [/ lambda /g, ' λ '],
    [/ delta /g, ' Δ '],
    [/ infinity /g, ' ∞ '],
    [/ percent /g, '% '],
  ];
  for (let pass = 0; pass < 2; pass++) for (const [re, to] of rules) s = s.replace(re, to as never);
  // Numbers and letters next to each other multiply: "2 x" → "2x", "3 i" → "3i".
  s = s.replace(/ (\d+) ([a-zπθαβλ])(?=[ ²³⁰-⁹ⁿ])/g, ' $1$2');
  // Tidy the spacing around brackets.
  s = s.replace(/\( /g, '(').replace(/ \)/g, ')').replace(/ +/g, ' ').trim();
  const left = s
    .replace(/@\d+@/g, '')
    .split(/[^a-z]+/i)
    .filter((w) => w.length > 1 && !KNOWN.has(w) && !/^d[a-z]$/.test(w));
  return { text: s, sure: left.length === 0 && s.length > 0 };
}
