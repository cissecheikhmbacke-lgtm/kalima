/*
  author.ts: the "Author" moment (spec 4, 6). The teacher's course or assignment text
  becomes a compact tutor pack in ONE cloud call with structured output.

  Why the cloud here: a chapter can be tens of thousands of characters and needs careful
  reasoning to extract notions, hint ladders and typical mistakes. That is far beyond
  Gemini Nano's input limit. It runs once, before class, while the teacher is online.

  The prompt insists that packs NEVER contain final answers of assignment exercises. The
  app also checks the result (zod + final-answer heuristics), and the teacher's review
  screen is the final gate.
*/
import { generate, parseJsonLoose } from './call';
import { authorModel, ThinkingLevel } from './models';
import { cloudModels } from './firebase';

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}
import { AssignmentPackSchema, CoursePackSchema, type AssignmentPack, type CoursePack } from '../domain/schemas';

export const MAX_SOURCE_CHARS = 60_000;

const str = { type: 'string' } as const;
const strArr = { type: 'array', items: str } as const;
const obj = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
});

const prereq = obj({ id: str, title: str, content: str, fromTopic: str, keywords: strArr });
const falseClaim = obj({ id: str, claim: str, counterexample: str, why: str, keywords: strArr });

export const COURSE_JSON_SCHEMA = obj({
  notions: { type: 'array', items: obj({ id: str, title: str, summary: str, keyPoints: strArr, example: str, keywords: strArr }, ['id', 'title', 'summary', 'keyPoints', 'keywords']) },
  prerequisites: { type: 'array', items: prereq },
  falseClaims: { type: 'array', items: falseClaim },
  misconceptions: { type: 'array', items: obj({ id: str, description: str, hint: str, keywords: strArr }) },
  quiz: {
    type: 'array',
    items: obj({ id: str, question: str, choices: strArr, correctIndex: { type: 'integer' }, explanation: str }),
  },
});

export const ASSIGNMENT_JSON_SCHEMA = obj({
  exercises: {
    type: 'array',
    items: obj({
      id: str,
      title: str,
      statement: str,
      methodSkeleton: strArr,
      hints: { type: 'array', items: obj({ level: { type: 'integer' }, text: str }) },
      misconceptions: { type: 'array', items: obj({ id: str, pattern: str, targetedHint: str, keywords: strArr }) },
      keywords: strArr,
    }),
  },
  prerequisites: { type: 'array', items: prereq },
  falseClaims: { type: 'array', items: falseClaim },
});

export function authorPrompt(kind: 'course' | 'assignment', source: string, teacherName: string): string {
  const common = [
    'You prepare a compact "tutor pack" for Kalima, a classroom tutor that gives hints, not answers.',
    'Write in plain English for students. Plain math like "3x + 5 = 20", "x²", "√9", "→". Never LaTeX.',
    'Use short ids made of lowercase letters, digits and dashes (for example "n-inverse", "ex1-m-sign"). Ids must be unique.',
    'Each item has 3 to 8 lowercase "keywords" a student might use when asking about it.',
    '"prerequisites" are rules or formulas from OTHER topics the student needs (fromTopic names that topic).',
    '"falseClaims" are tempting but false general statements students make, each with a concrete counterexample phrased as a question when possible ("And with x = 2? ...").',
  ];
  if (kind === 'course')
    return [
      ...common,
      'Create a COURSE pack from the material below: 4 to 10 notions (summary in 1-2 sentences, 2-4 key points, an optional short example), the prerequisites, 2-5 false claims, 2-6 common misconceptions with a hint each, and exactly 5 multiple-choice quiz questions (4 choices, correctIndex 0-3, a one-sentence explanation).',
      `Teacher: ${teacherName}.`,
      'MATERIAL:',
      source,
    ].join('\n');
  return [
    ...common,
    'Create an ASSIGNMENT pack from the exercises below. For EACH exercise: a short title ("Exercise 1 · ..."), the full statement as given, a "methodSkeleton" of 2-6 generic step NAMES without any result ("Isolate the term with x", "Divide both sides by the coefficient"), exactly 3 hints of increasing help (level 1: a question that points to the idea; level 2: the first concrete move; level 3: the remaining method), and 2-3 typical mistakes ("pattern" describes what the student writes, "targetedHint" is a question that helps them see it).',
    'ABSOLUTE RULE: NEVER include the final answer, any numeric result of an exercise, or a complete worked solution. Hints describe moves, never their results. Do not write "x = <number>" for an exercise unknown anywhere.',
    `Teacher: ${teacherName}.`,
    'EXERCISES:',
    source,
  ].join('\n');
}

/** Makes ids unique and well-formed whatever the model produced. */
function cleanIds<T extends { id: string }>(items: T[], prefix: string, seen: Set<string>): T[] {
  return items.map((it, i) => {
    let id = (it.id || `${prefix}${i + 1}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || `${prefix}${i + 1}`;
    while (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    return { ...it, id };
  });
}

export function normalizeCourse(raw: unknown): CoursePack {
  const r = raw as CoursePack;
  const seen = new Set<string>();
  const fixed = {
    notions: cleanIds(r.notions ?? [], 'n-', seen).map((n) => ({ ...n, example: n.example || undefined, keywords: n.keywords ?? [] })),
    prerequisites: cleanIds(r.prerequisites ?? [], 'p-', seen),
    falseClaims: cleanIds(r.falseClaims ?? [], 'f-', seen),
    misconceptions: cleanIds(r.misconceptions ?? [], 'm-', seen),
    quiz: cleanIds(r.quiz ?? [], 'q-', seen).slice(0, 5),
  };
  return CoursePackSchema.parse(fixed);
}

export function normalizeAssignment(raw: unknown): AssignmentPack {
  const r = raw as AssignmentPack;
  const seen = new Set<string>();
  const exercises = cleanIds(r.exercises ?? [], 'ex', seen).map((e) => {
    const byLevel = (l: 1 | 2 | 3) => e.hints?.find((h) => h.level === l)?.text ?? e.hints?.[l - 1]?.text ?? '';
    return {
      ...e,
      hints: [
        { level: 1 as const, text: byLevel(1) || 'What is the first thing you need to find?' },
        { level: 2 as const, text: byLevel(2) || 'Look at the method steps: which one comes first?' },
        { level: 3 as const, text: byLevel(3) || 'Apply the remaining steps one at a time, then check.' },
      ] as [{ level: 1; text: string }, { level: 2; text: string }, { level: 3; text: string }],
      misconceptions: cleanIds(e.misconceptions ?? [], `${e.id}-m`, seen),
      keywords: e.keywords ?? [],
    };
  });
  return AssignmentPackSchema.parse({
    exercises,
    prerequisites: cleanIds(r.prerequisites ?? [], 'p-', seen),
    falseClaims: cleanIds(r.falseClaims ?? [], 'f-', seen),
  });
}

export type AuthorStep = 'extract' | 'write' | 'check';

export async function authorPack(
  kind: 'course' | 'assignment',
  source: string,
  teacherName: string,
  onStep: (s: AuthorStep) => void,
): Promise<{ content: CoursePack | AssignmentPack; model: string; ms: number }> {
  if (source.length > MAX_SOURCE_CHARS)
    throw new Error(`This text is ${source.length.toLocaleString()} characters long. The limit is 60,000: split it into smaller packs.`);
  onStep('write');
  const schema = kind === 'course' ? COURSE_JSON_SCHEMA : ASSIGNMENT_JSON_SCHEMA;
  const prompt = authorPrompt(kind, source, teacherName);
  const t0 = performance.now();
  // No warm-up ping: the author model (gemini-3.5-flash, low thinking: about 75 s for three
  // exercises in our tests; with default thinking it took over 150 s) is called directly.
  // If it fails or takes longer than 90 s we retry once with the tutor model (about 5 s).
  let model = cloudModels.author;
  let result;
  try {
    result = await withTimeout(generate(authorModel(schema, model, ThinkingLevel.LOW), prompt), 90_000);
  } catch (e) {
    if (model === cloudModels.fallback) throw e;
    console.warn(`[kalima] author model ${model} failed, falling back to ${cloudModels.fallback}`, e);
    model = cloudModels.fallback;
    result = await generate(authorModel(schema, model), prompt);
  }
  console.info(`[kalima] author model used: ${model}`);
  onStep('check');
  const raw = parseJsonLoose(result.text);
  const content = kind === 'course' ? normalizeCourse(raw) : normalizeAssignment(raw);
  return { content, model, ms: Math.round(performance.now() - t0) };
}

/** Extracts the text of a PDF in the browser (pdf.js). The file never leaves the computer. */
export async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    let lastY: number | null = null;
    const out: string[] = [];
    for (const item of content.items as Array<{ str: string; transform: number[]; hasEOL?: boolean }>) {
      const y = item.transform?.[5];
      if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2) {
        out.push(line.trim());
        line = '';
      }
      line += item.str + (item.hasEOL ? '\n' : ' ');
      lastY = y ?? lastY;
    }
    out.push(line.trim());
    pages.push(out.join('\n'));
  }
  return pages.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}
