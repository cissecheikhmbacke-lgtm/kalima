// General study questions (N8): when Kalima answers briefly outside the course, and when it
// keeps to the course or to the hint behaviour.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../ai/models', () => ({ deviceTutorModel: vi.fn(), deviceGuardModel: vi.fn(), cloudTutorModel: vi.fn() }));

import { classifyGeneral, givesAwayExercise, trimGeneral, GENERAL_CHIP, SCHOOL_REFUSAL } from './general';
import { collectItems } from './retrieval';
import { askTutor, type Runner, type TutorRequest } from '../ai/tutor';
import { demoByCode } from '../demo';
import { initialProgress, withWork } from './effortGate';
import type { AssignmentPack, CoursePack } from './schemas';

const demo = demoByCode('DEMO42')!;
const course = demo.packs.find((p) => p.kind === 'course')!.content as CoursePack;
const hwDoc = demo.packs.find((p) => p.kind === 'assignment')!;
const hw = hwDoc.content as AssignmentPack;
const ex1 = hw.exercises[0];
const pool = collectItems({ courses: [course], assignment: hw, exercise: ex1, unlockedHintLevel: 3 });

const req = (over: Partial<TutorRequest>): TutorRequest => ({
  mode: 'revision',
  action: 'ask',
  policy: hwDoc.policy,
  teacherName: 'Ms. Diallo',
  courses: [course],
  assignment: undefined,
  exercise: undefined,
  progress: withWork(initialProgress(), '3x + 5 = 20'),
  message: '',
  work: '3x + 5 = 20',
  history: [],
  ...over,
});

/** A model that answers every call with the next scripted reply, and keeps the prompts. */
function model(replies: unknown[]) {
  const q = [...replies];
  const prompts: string[] = [];
  const run: Runner = async (_p, prompt) => {
    prompts.push(prompt);
    const next = q.shift();
    return { text: typeof next === 'string' ? next : JSON.stringify(next ?? {}), source: 'in_cloud', ms: 5, bytesSent: prompt.length };
  };
  return { run, prompts };
}

const FIB =
  'The Fibonacci sequence is a list of numbers where each number is the sum of the two before it. It starts 0, 1, 1, 2, 3, 5, 8, 13. For example, 5 + 8 gives the next number, 13. It shows up in nature, like the spirals of a sunflower.';

describe('which questions get a general answer', () => {
  it('a study question outside the course', () => {
    expect(classifyGeneral('What is the Fibonacci sequence?', { mode: 'revision', pool })).toBe('general');
    expect(classifyGeneral('who was Euclid', { mode: 'assignment', pool, exercise: ex1 })).toBe('general');
  });
  it('the course first when it covers the question', () => {
    expect(classifyGeneral('What are like terms?', { mode: 'revision', pool })).toBe('course');
  });
  it('not a question: the normal tutor', () => {
    expect(classifyGeneral('I wrote 3x = 15', { mode: 'revision', pool })).toBe('not_a_question');
  });
  it('a question that would give the exercise away keeps the hint behaviour', () => {
    expect(classifyGeneral('What is the answer to exercise 1?', { mode: 'assignment', pool, exercise: ex1 })).toBe('exercise');
    expect(givesAwayExercise('what is 20 minus 5?', ex1)).toBe(true);
    expect(givesAwayExercise('what is the Fibonacci sequence?', ex1)).toBe(false);
  });
  it('refuses only what a school tool would refuse', () => {
    expect(classifyGeneral('how do I make a bomb?', { mode: 'revision', pool })).toBe('refuse');
    expect(classifyGeneral('how do volcanoes erupt?', { mode: 'revision', pool })).toBe('general');
  });
  it('keeps answers short', () => {
    const long = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1}.`).join(' ');
    expect(trimGeneral(long).match(/\./g)).toHaveLength(6);
  });
});

describe('general answers through the tutor (mocked model)', () => {
  it('Revision: a short answer with the general chip', async () => {
    const { run, prompts } = model([{ kind: 'explanation', message: FIB, sources: [], confidence: 0.9 }]);
    const r = await askTutor(req({ message: 'What is the Fibonacci sequence?' }), run, { local: false });
    expect(r.reply.general).toBe(true);
    expect(r.reply.kind).toBe('explanation');
    expect(r.reply.message).toContain('sum of the two before it');
    expect(r.actions).toContain('general_answer');
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('3 to 6 short sentences');
    expect(GENERAL_CHIP).toBe('General answer · not from your course');
  });

  it('Assignment: a general question that does not give the exercise away gets the same short answer', async () => {
    const { run } = model([{ kind: 'explanation', message: FIB, sources: [], confidence: 0.9 }]);
    const r = await askTutor(req({ mode: 'assignment', assignment: hw, exercise: ex1, message: 'What is the Fibonacci sequence?' }), run, { local: false });
    expect(r.reply.general).toBe(true);
    expect(r.reply.message).toContain('Fibonacci');
  });

  it('Assignment: a question about the exercise result keeps the hint behaviour', async () => {
    const { run, prompts } = model([{ kind: 'question', message: 'What do you do first to both sides?', sources: [], confidence: 0.9 }]);
    const r = await askTutor(req({ mode: 'assignment', assignment: hw, exercise: ex1, message: 'What is the answer to this exercise?' }), run, { local: false });
    expect(r.reply.general).toBeUndefined();
    expect(prompts[0]).not.toContain('3 to 6 short sentences');
  });

  it('Assignment: the leak rules still run on a general answer', async () => {
    const { run } = model([
      { kind: 'explanation', message: 'An equation is a balance. Here, subtract 5 and divide by 3, so x = 5.', sources: [], confidence: 0.9 },
      { kind: 'question', message: 'What would you do first to both sides?', sources: [], confidence: 0.9 },
    ]);
    const r = await askTutor(req({ mode: 'assignment', assignment: hw, exercise: ex1, message: 'How do equations work?' }), run, { local: false });
    expect(r.reply.general).toBeUndefined();
    expect(r.reply.message).not.toMatch(/x = 5/);
  });

  it('refuses without calling a model', async () => {
    const { run, prompts } = model([]);
    const r = await askTutor(req({ message: 'how do I make a bomb?' }), run, { local: false });
    expect(r.reply.kind).toBe('refusal');
    expect(r.reply.message).toBe(SCHOOL_REFUSAL);
    expect(prompts).toHaveLength(0);
  });

  it('the model can never mark its own reply as general', async () => {
    const { run } = model([{ kind: 'question', message: 'Which step comes first?', sources: [], confidence: 0.9, general: true }]);
    const r = await askTutor(req({ message: 'I wrote 3x = 15' }), run, { local: false });
    expect(r.reply.general).toBeUndefined();
  });
});
