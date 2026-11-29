/*
  retrieval.ts: finds the 4 pack items most relevant to what the student just wrote,
  with no AI at all (works offline, instant, deterministic).

  Why: Gemini Nano has a small context window, so we can't paste a whole pack into every
  prompt. A tiny BM25 scorer (the classic search-engine formula) picks the best items:
  words that are rare across the pack count more than common ones, and repeated words
  give diminishing returns. Keywords chosen by the author count double.
*/
import type { AssignmentPack, CoursePack, Exercise } from './schemas';

export type RetrievedKind =
  | 'notion'
  | 'prerequisite'
  | 'falseClaim'
  | 'misconception'
  | 'hint'
  | 'exerciseMisconception'
  | 'method';

export type PackItem = {
  id: string;
  kind: RetrievedKind;
  title: string;
  /** Text given to the model (short). */
  text: string;
  keywords: string[];
};

const STOP = new Set(
  (
    'a an the and or but if then else of to in on at by for with from as is are was were be been being it its this that these those ' +
    'i me my you your we our he she they them his her their what which who whom how why when where do does did can could should would ' +
    'will just so not no yes than too very about into over under again there here all any each some such only own same also please ' +
    'get got make made have has had am im dont doesnt cant i\'m don\'t can\'t what\'s whats give tell'
  ).split(/\s+/),
);

/** Lowercase, split on anything that isn't a letter, digit or ², drop stop words, strip plural "s". */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9²³√]+/)
    .filter((t) => t.length > 0 && !STOP.has(t))
    .map(stem);
}

function stem(t: string): string {
  if (t.length > 4 && t.endsWith('ies')) return t.slice(0, -3) + 'y';
  if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('us') && !t.endsWith('is')) return t.slice(0, -1);
  return t;
}

/** All items a tutor may cite for this session. Only unlocked hints are included. */
export function collectItems(opts: {
  courses: CoursePack[];
  assignment?: AssignmentPack;
  exercise?: Exercise;
  unlockedHintLevel?: number;
}): PackItem[] {
  const items: PackItem[] = [];
  for (const c of opts.courses) {
    for (const n of c.notions)
      items.push({
        id: n.id,
        kind: 'notion',
        title: n.title,
        text: `${n.summary} ${n.keyPoints.join(' ')}${n.example ? ` Example: ${n.example}` : ''}`,
        keywords: n.keywords,
      });
    for (const p of c.prerequisites)
      items.push({ id: p.id, kind: 'prerequisite', title: p.title, text: p.content, keywords: p.keywords });
    for (const f of c.falseClaims)
      items.push({
        id: f.id,
        kind: 'falseClaim',
        title: f.claim,
        text: `False claim: "${f.claim}". Counterexample: ${f.counterexample} Why: ${f.why}`,
        keywords: f.keywords,
      });
    for (const m of c.misconceptions)
      items.push({ id: m.id, kind: 'misconception', title: m.description, text: m.hint, keywords: m.keywords });
  }
  const a = opts.assignment;
  if (a) {
    for (const p of a.prerequisites)
      items.push({ id: p.id, kind: 'prerequisite', title: p.title, text: p.content, keywords: p.keywords });
    for (const f of a.falseClaims)
      items.push({
        id: f.id,
        kind: 'falseClaim',
        title: f.claim,
        text: `False claim: "${f.claim}". Counterexample: ${f.counterexample} Why: ${f.why}`,
        keywords: f.keywords,
      });
  }
  const ex = opts.exercise;
  if (ex) {
    const unlocked = opts.unlockedHintLevel ?? 0;
    for (const h of ex.hints)
      if (h.level <= unlocked)
        items.push({
          id: `${ex.id}-h${h.level}`,
          kind: 'hint',
          title: `Hint level ${h.level}`,
          text: h.text,
          keywords: ex.keywords,
        });
    for (const m of ex.misconceptions)
      items.push({
        id: m.id,
        kind: 'exerciseMisconception',
        title: m.pattern,
        text: `If the student ${m.pattern}: ${m.targetedHint}`,
        keywords: m.keywords,
      });
  }
  return dedupe(items);
}

function dedupe(items: PackItem[]): PackItem[] {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
}

const K1 = 1.2;
const B = 0.75;

/** BM25 over title + text + keywords (keywords weighted x2). Returns the top `k` items. */
export function retrieve(query: string, items: PackItem[], k = 4): Array<PackItem & { score: number }> {
  const q = [...new Set(tokenize(query))];
  if (!q.length || !items.length) return [];
  const docs = items.map((it) => tokenize(`${it.title} ${it.text} ${it.keywords.join(' ')} ${it.keywords.join(' ')}`));
  const avg = docs.reduce((s, d) => s + d.length, 0) / docs.length;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const N = docs.length;
  const scored = items.map((it, i) => {
    const d = docs[i];
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of q) {
      const f = tf.get(t);
      if (!f) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.length) / avg)));
    }
    return { ...it, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
