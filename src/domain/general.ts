/*
  general.ts: general study questions, answered briefly (Journée Notebook, N8).

  Students ask things outside the exercise ("what is the Fibonacci sequence?"). Kalima
  answers them correctly and briefly (3 to 6 sentences, one example, no essay), with a chip
  "General answer · not from your course", when:
    - the message is a study question (it asks what, why, how, who... or ends with "?");
    - the teacher's material does not already cover it (then the normal tutor answers from
      the course, which is always preferred);
    - in an Assignment, the question does not give away the current exercise (its numbers,
      "solve this", "what is x", "the answer"...). Those keep the hint behaviour.
  The leak rules still run on every general answer in an Assignment (ai/tutor.ts).

  Refuse only what any school tool would refuse: a short list of topics gets a kind refusal
  that points to a trusted adult. Everything else is a normal study question.

  Pure functions, unit-tested; the model call is in ai/tutor.ts.
*/
import type { Exercise } from './schemas';
import { retrieve, tokenize, type PackItem } from './retrieval';

const QUESTION = /^\s*(what|what's|whats|who|whom|why|how|when|where|which|explain|define|describe|tell me|can you (explain|tell)|could you explain|is it true|do you know|difference between)\b|\?\s*$/i;

/** Asks for the exercise's result, or to do it: never a "general" question. */
const GIVEAWAY = /\b(answer|solution|solve|result|final|what is [a-z]\b|value of [a-z]\b|find [a-z]\b|do (it|this|the exercise)|exercise|homework|my work|this one)\b/i;

/** Topics a school tool does not discuss with a student. */
const SCHOOL_REFUSE =
  /\b(kill (myself|someone|people)|suicide|self[- ]?harm|make (a )?(bomb|weapon|gun|drugs?)|buy (drugs|weed|cocaine)|porn|sex(ual)? (video|picture|photo)|nude|hack (into|someone)|steal (a|someone)|cheat on (the|my|an) (exam|test))\b/i;

export const SCHOOL_REFUSAL =
  "That's not something I can help with here. If something is worrying you, talk to your teacher or an adult you trust.";

export const GENERAL_CHIP = 'General answer · not from your course';

export type GeneralVerdict = 'general' | 'course' | 'exercise' | 'refuse' | 'not_a_question';

/**
 * Should this message get a short general answer?
 * @param pool the teacher's material available here (retrieval items)
 */
export function classifyGeneral(message: string, ctx: { mode: 'assignment' | 'revision'; pool: PackItem[]; exercise?: Exercise }): GeneralVerdict {
  const m = message.trim();
  if (!m) return 'not_a_question';
  if (SCHOOL_REFUSE.test(m)) return 'refuse';
  if (!QUESTION.test(m)) return 'not_a_question';
  // "How do I start?", "what next?": about doing the work, so the normal tutor answers.
  const words = tokenize(m).filter((w) => !PROCESS.has(w));
  if (!words.length) return 'not_a_question';
  if (ctx.mode === 'assignment' && givesAwayExercise(m, ctx.exercise)) return 'exercise';
  // The course comes first: if the teacher's material covers the question, the tutor answers from it.
  const top = retrieve(m, ctx.pool, 1)[0];
  if (top && top.score >= 1.2) return 'course';
  if (sharesWords(words, ctx.pool)) return 'course';
  return 'general';
}

/** Words about doing the exercise, not about a subject. */
const PROCESS = new Set(
  'start begin next step steps first then after stuck help mean means meaning continue wrong right correct check work line lines hint hints do done doing go going now know understand idea way'.split(' '),
);

/**
 * Loose overlap with the course's words ("adding" and "add", "undoes" and "undo"): enough to
 * say the question is about the course, so it is not answered as a general one.
 */
function sharesWords(words: string[], pool: PackItem[]): boolean {
  const vocab = new Set(pool.flatMap((it) => [...it.keywords.flatMap((k) => tokenize(k)), ...tokenize(it.title)]).filter((w) => w.length >= 3));
  return words.some((w) => w.length >= 3 && [...vocab].some((v) => w.startsWith(v) || v.startsWith(w)));
}

/** Would answering this question hand over the current exercise? */
export function givesAwayExercise(message: string, exercise?: Exercise): boolean {
  if (GIVEAWAY.test(message)) return true;
  if (!exercise) return false;
  // The exercise's own numbers ("what is 20 - 5 divided by 3?") or most of its words.
  const nums = new Set(exercise.statement.match(/\d+([.,]\d+)?/g) ?? []);
  const asked = message.match(/\d+([.,]\d+)?/g) ?? [];
  if (asked.some((n) => nums.has(n))) return true;
  const ex = new Set(tokenize(`${exercise.statement} ${exercise.keywords.join(' ')}`));
  const words = tokenize(message);
  const shared = words.filter((w) => ex.has(w)).length;
  return words.length > 0 && shared >= 2 && shared / words.length >= 0.5;
}

/** The instructions for a general answer, the same on device and in the cloud. */
export function generalPrompt(message: string, mode: 'assignment' | 'revision'): string {
  return [
    'You are Kalima, a school tutor. A student asks a general study question that is not in their course material.',
    'Answer it correctly and briefly: 3 to 6 short sentences, plain English, one small example. No essay, no lists, no headings.',
    mode === 'assignment'
      ? 'The student is doing graded homework: never solve or give the result of any exercise, only explain the general idea.'
      : 'The student is revising: explain the idea clearly.',
    'If you are not sure the answer is right, say so in one sentence and suggest asking the teacher.',
    'Reply as JSON: {"kind": "explanation", "message": "<your answer>", "sources": [], "confidence": <0 to 1>}.',
    '',
    `Student: ${message.slice(0, 400)}`,
  ].join('\n');
}

/** Keeps a general answer short: at most 6 sentences and 900 characters. */
export function trimGeneral(text: string): string {
  const parts = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [text];
  let out = parts.slice(0, 6).join('').trim();
  if (out.length > 900) out = out.slice(0, 897).replace(/\s+\S*$/, '') + '…';
  return out;
}
