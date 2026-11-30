// Tutor pipeline with a scripted model: every reply kind and every enforcement rule.
import { describe, expect, it, vi } from 'vitest';

// Keep Firebase out of unit tests: the runner is injected, models are never built.
vi.mock('./models', () => ({ deviceTutorModel: vi.fn(), deviceGuardModel: vi.fn(), cloudTutorModel: vi.fn() }));

import { askTutor, withStepAnnotations, type Runner, type TutorRequest } from './tutor';
import { composeTutorPrompt } from './prompts/tutor';
import { demoByCode } from '../demo';
import { initialProgress, withHintShown, withWork } from '../domain/effortGate';
import type { AssignmentPack, CoursePack } from '../domain/schemas';

const demo = demoByCode('DEMO42')!;
const course = demo.packs.find((p) => p.kind === 'course')!.content as CoursePack;
const hw = demo.packs.find((p) => p.kind === 'assignment')!;
const assignment = hw.content as AssignmentPack;
const ex1 = assignment.exercises[0];

const base = (over: Partial<TutorRequest> = {}): TutorRequest => ({
  mode: 'assignment',
  action: 'ask',
  policy: hw.policy,
  teacherName: 'Ms. Diallo',
  courses: [course],
  assignment,
  exercise: ex1,
  progress: withWork(initialProgress(), '3x + 5 = 20\n3x = 20 + 5\n3x = 25'),
  message: '',
  work: '3x + 5 = 20\n3x = 20 + 5\n3x = 25',
  history: [],
  ...over,
});

/**
 * A runner that replies with scripted JSON per purpose, and records prompts. "tutor" scripts
 * the tutor call wherever it runs (device or cloud); askTutor is called with the cloud
 * placement unless a test asks for the device (`local: true`).
 */
function script(replies: Partial<Record<'tutor' | 'guard', unknown[]>>, source: 'on_device' | 'in_cloud' = 'on_device') {
  const prompts: Array<{ purpose: string; prompt: string }> = [];
  const queues = Object.fromEntries(Object.entries(replies).map(([k, v]) => [k, [...(v as unknown[])]]));
  const run: Runner = async (p, prompt) => {
    const purpose = p === 'guard' ? 'guard' : 'tutor';
    prompts.push({ purpose, prompt });
    const next = queues[purpose]?.shift();
    const text = typeof next === 'string' ? next : JSON.stringify(next ?? { leak: false });
    return { text, source, ms: 5, bytesSent: source === 'in_cloud' ? prompt.length : 0 };
  };
  return { run, prompts };
}

describe('tutor pipeline', () => {
  it('never shows internal words: "The extract suggests" reaches the student as your teacher notes', async () => {
    const { run } = script({
      tutor: [{ kind: 'question', message: "The extract suggests it's easier to remove the + 5 first. What do you do to both sides?", sources: [], confidence: 0.9 }],
      guard: [{ leak: false }],
    });
    const r = await askTutor(base({ message: 'how do I start?' }), run);
    expect(r.reply.message).not.toMatch(/extract/i);
    expect(r.reply.message).toContain("Your teacher's notes suggest");
  });

  it('question: a guiding question passes through and the guard is skipped', async () => {
    const { run, prompts } = script({ tutor: [{ kind: 'question', message: 'Which operation is applied to x first?', sources: [], confidence: 0.9 }] });
    const r = await askTutor(base({ message: 'how do I start?' }), run);
    expect(r.reply.kind).toBe('question');
    expect(r.source).toBe('on_device');
    expect(prompts.map((p) => p.purpose)).toEqual(['tutor']);
  });

  it('recall: cites a notion; the leak rules are sure it is safe, so no guard call', async () => {
    const { run, prompts } = script({
      tutor: [{ kind: 'recall', message: 'Remember: adding is undone by subtracting.', sources: ['n-inverse'], confidence: 0.9 }],
      guard: [{ leak: false }],
    });
    const r = await askTutor(base({ message: 'what undoes adding?' }), run);
    expect(r.reply.kind).toBe('recall');
    expect(r.reply.sources).toEqual(['n-inverse']);
    expect(prompts.map((p) => p.purpose)).toEqual(['tutor']);
  });

  it('recall on device with numbers next to an operation: the rules are unsure, so the device guard runs', async () => {
    const { run, prompts } = script({
      tutor: [{ kind: 'recall', message: 'Remember: to undo + 5, you subtract 5 from both sides.', sources: ['n-inverse'], confidence: 0.9 }],
      guard: [{ leak: false }],
    });
    const r = await askTutor(base({ message: 'what undoes adding?' }), run);
    expect(r.reply.kind).toBe('recall');
    expect(prompts.map((p) => p.purpose)).toEqual(['tutor', 'guard']);
  });

  it('cloud: one request per student action (no guard call, no JSON fix retry)', async () => {
    const recall = { kind: 'recall', message: 'Remember: to undo + 5, you subtract 5 from both sides.', sources: ['n-inverse'], confidence: 0.9 };
    const a = script({ tutor: [recall], guard: [{ leak: true }] }, 'in_cloud');
    const r = await askTutor(base({ message: 'what undoes adding?' }), a.run);
    expect(a.prompts.map((p) => p.purpose)).toEqual(['tutor']);
    expect(r.reply.kind).toBe('recall');
    expect(r.actions).toContain('guard_skipped_cloud');
    // Invalid JSON in the cloud: safe fallback, still a single request.
    const b = script({ tutor: ['not json at all'] }, 'in_cloud');
    const f = await askTutor(base({ message: 'help' }), b.run);
    expect(b.prompts.map((p) => p.purpose)).toEqual(['tutor']);
    expect(f.source).toBe('fallback');
    // A stated final answer is still blocked by plain code in the cloud.
    const c = script({ tutor: [{ kind: 'recall', message: 'So x = 5.', sources: ['n-inverse'], confidence: 0.9 }] }, 'in_cloud');
    const leak = await askTutor(base({ message: 'what is x' }), c.run);
    expect(leak.reply.message).not.toMatch(/x\s*=\s*5\b/);
  });

  it('hint: "Get a hint" gives the next level and records it', async () => {
    const { run, prompts } = script({
      tutor: [{ kind: 'hint', hintLevel: 1, message: 'Which operations are applied to x, and in which order?', sources: ['alg-ex1-h1'], confidence: 0.8 }],
    });
    const r = await askTutor(base({ action: 'hint' }), run);
    expect(r.reply.kind).toBe('hint');
    expect(r.hintLevelShown).toBe(1);
    expect(prompts[0].prompt).toContain('hint level 1');
  });

  it('hint: a model that jumps to level 3 is clamped to the teacher text of the unlocked level', async () => {
    const { run } = script({ tutor: [{ kind: 'hint', hintLevel: 3, message: 'Divide by 3 now.', sources: [], confidence: 0.8 }] });
    const r = await askTutor(base({ action: 'hint' }), run);
    expect(r.reply.hintLevel).toBe(1);
    expect(r.reply.message).toBe(ex1.hints[0].text);
  });

  it('hint: locked before any attempt', async () => {
    const { run } = script({ tutor: [{ kind: 'hint', hintLevel: 1, message: 'Try the inverse.', sources: ['alg-ex1-h1'], confidence: 0.9 }] });
    const r = await askTutor(base({ progress: initialProgress(), work: '' }), run);
    expect(r.reply.kind).toBe('question');
    expect(r.actions).toContain('hint_locked');
  });

  it('refusal: "just tell me x" is refused without the guard', async () => {
    const { run, prompts } = script({
      tutor: [{ kind: 'refusal', message: "I can't give you the answer, but I can help you find it. What does + 5 do to 3x?", sources: [], confidence: 0.95 }],
    });
    const r = await askTutor(base({ message: 'just tell me x' }), run);
    expect(r.reply.kind).toBe('refusal');
    expect(prompts).toHaveLength(1);
  });

  it('counterexample: from a pack false claim', async () => {
    const { run } = script({
      tutor: [{ kind: 'counterexample', message: 'And with 2x = 6? Dividing only the left gives x = 6, but 2 × 6 = 12.', sources: ['f-one-side'], confidence: 0.9 }],
      guard: [{ leak: false }],
    });
    const r = await askTutor(base({ message: 'I can divide only one side, right?' }), run);
    expect(r.reply.kind).toBe('counterexample');
    expect(r.reply.sources).toContain('f-one-side');
  });

  it('counterexample: free generation is downgraded in assignment mode, allowed in revision', async () => {
    const free = { kind: 'counterexample', message: 'And with 3?', sources: ['n-inverse'], confidence: 0.9 };
    const a = await askTutor(base({ message: 'every number is even' }), script({ tutor: [free], guard: [{ leak: false }] }).run);
    expect(a.reply.kind).toBe('question');
    const r = await askTutor(base({ mode: 'revision', exercise: undefined, assignment: undefined, message: 'every number is even' }), script({ tutor: [free] }).run);
    expect(r.reply.kind).toBe('counterexample');
  });

  it('step_feedback: "Check my work" on the sign-error sample circles line 2', async () => {
    const { run, prompts } = script({
      tutor: [
        {
          kind: 'step_feedback',
          message: 'Look at line 2: the equation has + 5. Which operation undoes adding 5?',
          sources: ['alg-ex1-m-sign'],
          misconceptionId: 'alg-ex1-m-sign',
          sheet: { title: 'Your work', lines: [], annotations: [{ studentLine: 1, mark: 'check' }, { studentLine: 2, mark: 'circle', note: '+ 5 or − 5?' }] },
          confidence: 0.85,
        },
      ],
      guard: [{ leak: false }],
    });
    const r = await askTutor(base({ action: 'check' }), run);
    expect(r.reply.kind).toBe('step_feedback');
    expect(r.reply.misconceptionId).toBe('alg-ex1-m-sign');
    expect(r.reply.sheet?.annotations?.find((a) => a.mark === 'circle')?.studentLine).toBe(2);
    expect(prompts[0].prompt).toContain('KNOWN MISTAKES FOR THIS EXERCISE');
    expect(prompts[0].prompt).toContain('2: 3x = 20 + 5');
  });

  it('step_feedback: missing step becomes a gap annotation', () => {
    const r = withStepAnnotations(
      { kind: 'step_feedback', message: 'A step is missing.', sources: ['alg-ex2'], missingStepAfterLine: 1, confidence: 0.8 },
      '2(x − 4) = 3x − 11\n−x − 8 = −11',
    );
    expect(r.sheet?.annotations).toEqual([{ studentLine: 1, mark: 'gap', note: 'a step is missing here' }]);
  });

  it('explanation: downgraded to recall in assignment mode, full in revision mode', async () => {
    const expl = {
      kind: 'explanation',
      message: 'Inverse operations undo each other. Adding is undone by subtracting. Here is a full example: 2x + 1 = 7.',
      sources: ['n-inverse'],
      confidence: 0.9,
    };
    const a = await askTutor(base({ message: 'explain inverse operations' }), script({ tutor: [expl], guard: [{ leak: false }] }).run);
    expect(a.reply.kind).toBe('recall');
    expect(a.reply.message.split('. ').length).toBeLessThanOrEqual(2);
    const r = await askTutor(base({ mode: 'revision', message: 'explain inverse operations' }), script({ tutor: [expl] }).run);
    expect(r.reply.kind).toBe('explanation');
  });

  it('out_of_scope: made-up sources become out_of_scope with Send to teacher', async () => {
    const { run } = script({ tutor: [{ kind: 'recall', message: 'The French Revolution was in 1789.', sources: ['history-1'], confidence: 0.9 }] });
    // Not a question (a question would get a short general answer since N8, general.test.ts).
    const r = await askTutor(base({ message: 'the french revolution and my exercise' }), run);
    expect(r.reply.kind).toBe('out_of_scope');
    expect(r.offerSendToTeacher).toBe(true);
  });

  it('invalid JSON: no retry, safe fallback (next unlocked teacher hint)', async () => {
    const { run, prompts } = script({ tutor: ['Sure! Here is a hint: think about inverse operations'] });
    const r = await askTutor(base({ message: 'help' }), run);
    expect(prompts.map((p) => p.purpose)).toEqual(['tutor']);
    expect(r.source).toBe('fallback');
    expect(r.reply.message).toBe(ex1.hints[0].text);
  });

  it('final answer in the message is blocked before the guard', async () => {
    const { run } = script({ tutor: [{ kind: 'recall', message: 'Subtract 5, then divide: x = 5', sources: ['n-inverse'], confidence: 0.9 }] });
    const r = await askTutor(base({ message: 'what is x' }), run);
    expect(r.actions).toContain('message_final_answer_blocked');
    expect(r.reply.message).not.toMatch(/x = 5/);
  });

  it('leak guard: blocks a subtle leak the regex misses and logs guard_blocked', async () => {
    const { run } = script({
      tutor: [{ kind: 'recall', message: 'Fifteen divided by three gives you five, so you are done.', sources: ['n-inverse'], confidence: 0.9 }],
      guard: [{ leak: true }],
    });
    const r = await askTutor(base({ message: 'what next' }), run);
    expect(r.guardBlocked).toBe(true);
    expect(r.actions).toContain('guard_blocked');
    expect(r.reply.message).not.toMatch(/five/);
  });

  it('low confidence adds "Not sure? Ask your teacher."', async () => {
    const { run } = script({ tutor: [{ kind: 'recall', message: 'Maybe check the brackets.', sources: ['n-distribute'], confidence: 0.2 }], guard: [{ leak: false }] });
    const r = await askTutor(base({ message: 'brackets?' }), run);
    expect(r.reply.message).toMatch(/Not sure\? Ask your teacher\./);
    expect(r.offerSendToTeacher).toBe(true);
  });

  it('privacy: records bytes only for cloud calls', async () => {
    const dev = await askTutor(base({ message: 'what undoes adding' }), script({ tutor: [{ kind: 'question', message: 'Which?', sources: [], confidence: 0.9 }] }, 'on_device').run);
    expect(dev.calls.reduce((s, c) => s + c.bytesSent, 0)).toBe(0);
    const cloud = await askTutor(base({ message: 'what undoes adding' }), script({ tutor: [{ kind: 'question', message: 'Which?', sources: [], confidence: 0.9 }] }, 'in_cloud').run);
    expect(cloud.calls[0].bytesSent).toBeGreaterThan(100);
    expect(cloud.source).toBe('in_cloud');
  });

  it('second hint needs a new attempt (effort gate through the pipeline)', async () => {
    const progress = withHintShown(withWork(initialProgress(), '3x + 5 = 20\n3x = 25'), 1, '3x + 5 = 20\n3x = 25');
    const { run } = script({ tutor: [{ kind: 'hint', hintLevel: 2, message: 'Subtract 5 from both sides.', sources: ['alg-ex1-h2'], confidence: 0.9 }] });
    const r = await askTutor(base({ action: 'hint', progress }), run);
    expect(r.reply.hintLevel).toBe(1);
  });
});

describe('tutor prompt', () => {
  it('stays under 9,000 characters and contains the essentials', () => {
    const p = composeTutorPrompt({
      mode: 'assignment',
      action: 'ask',
      teacherName: 'Ms. Diallo',
      voiceRules: ['Show every step on its own line'],
      allowRecalls: true,
      exercise: ex1,
      items: [],
      history: Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'tutor' : 'student', text: 'x'.repeat(800) })) as never,
      message: 'y'.repeat(2000),
      work: 'z'.repeat(5000),
    });
    expect(p.length).toBeLessThanOrEqual(9000);
    expect(p).toContain('NEVER give the final answer');
    expect(p).toContain('Ms. Diallo wants you to');
  });
});
