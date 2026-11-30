/*
  wording.ts: the student never sees the tutor's plumbing.

  The prompts call the retrieved course items "extracts" (on device) or "MATERIAL" with ids
  and "sources" (cloud), and a small model sometimes repeats those words: Gemini Nano once
  answered "The extract suggests it's easier to remove the + 5 first". The prompts now ask
  for "your teacher's notes" or "the course", and this plain-code filter rewrites whatever
  still slips through, before anything is shown.

    the extract(s) [2]       -> your teacher's notes   (and "suggests" -> "suggest")
    extract 2, extract [2]   -> your teacher's notes
    the (course) pack        -> the course
    the provided context     -> the course
    the sources / the source -> your teacher's notes / the course
    sourceIndex: 2, [2]      -> removed
*/

const NOTES = "your teacher's notes";

/** Third-person verbs that follow "the extract", made plural for "your teacher's notes". */
const PLURAL: Record<string, string> = {
  is: 'are',
  was: 'were',
  has: 'have',
  does: 'do',
  "doesn't": "don't",
  "isn't": "aren't",
  "hasn't": "haven't",
  says: 'say',
};

function plural(verb: string): string {
  const low = verb.toLowerCase();
  if (PLURAL[low]) return PLURAL[low];
  if (/^(suggest|show|explain|mention|state|give|cover|describe|recommend|remind|use|define|tell|point|ask|focus|say|list)s$/i.test(verb)) return verb.slice(0, -1);
  if (/^(teach|match)es$/i.test(verb)) return verb.slice(0, -2);
  return verb;
}

/** Keeps the capital of a sentence start. */
function cap(original: string, replacement: string): string {
  return /^[A-Z]/.test(original) ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
}

export function studentWording(text: string): string {
  if (!text) return text;
  let s = text;
  // Index fields and bare citation numbers the model copied from the prompt.
  s = s.replace(/\s*\(?\bsource_?index\b\s*[:=]?\s*\d*\)?/gi, '');
  // "the extract suggests" -> "your teacher's notes suggest"
  s = s.replace(/\b(the|these|this|those|that)\s+extract(s?)\b(\s*\[?\d+\]?)?(\s+([A-Za-z']+))?/gi, (_m, det: string, pl: string, _n, sp?: string, verb?: string) => {
    const head = cap(det, NOTES);
    if (!verb) return head;
    return `${head}${sp!.replace(verb, pl ? verb : plural(verb))}`;
  });
  // "In extract 2," / "extract [1]" / "extracts 1 and 2"
  s = s.replace(/\bextracts?\s*\[?\d+\]?(\s*(and|,)\s*\[?\d+\]?)*/gi, (m) => cap(m, NOTES));
  s = s.replace(/\b(the|your)\s+(course\s+)?pack\b/gi, (m) => cap(m, 'the course'));
  s = s.replace(/\bthe\s+(provided\s+|given\s+)?context\b/gi, (m) => cap(m, 'the course'));
  s = s.replace(/\bthe\s+(provided\s+|given\s+)?sources\b/gi, (m) => cap(m, NOTES));
  s = s.replace(/\bthe\s+(provided\s+|given\s+)?source\b/gi, (m) => cap(m, 'the course'));
  // Citation brackets like "[2]" left alone in a sentence.
  s = s.replace(/\s*\[\d+\]/g, '');
  return s.replace(/ {2,}/g, ' ');
}
