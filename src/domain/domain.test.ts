import { describe, expect, it } from 'vitest';
import { plainMath } from './mathFormat';
import { aiBytes, formatBytes, jsonBytes, totalBytes, utf8Bytes, type OutgoingItem } from './privacy';
import {
  canGetHint,
  hintGateReason,
  initialProgress,
  unlockedLevel,
  withCheck,
  withHintShown,
  withWork,
} from './effortGate';
import { collectItems, retrieve, tokenize } from './retrieval';
import {
  enforce,
  FALLBACK_MESSAGE,
  firstSentences,
  hintSuspectsFinalAnswer,
  looksLikeFinalResult,
  safeFallback,
  type EnforceContext,
} from './policy';
import type { CoursePack, Exercise, TutorReply } from './schemas';

const exercise: Exercise = {
  id: 'ex1',
  title: 'One-step',
  statement: 'Solve 3x + 5 = 20.',
  methodSkeleton: ['Isolate the term with x', 'Divide both sides by the coefficient'],
  hints: [
    { level: 1, text: 'What is being done to x? Undo the last operation first.' },
    { level: 2, text: 'Subtract 5 from both sides.' },
    { level: 3, text: 'Now divide both sides by 3.' },
  ],
  misconceptions: [
    {
      id: 'ex1-m1',
      pattern: 'adds 5 instead of subtracting',
      targetedHint: 'Use the inverse operation.',
      keywords: ['sign', 'add', 'subtract'],
    },
  ],
  keywords: ['inverse', 'isolate', 'subtract', 'divide'],
};

const course: CoursePack = {
  notions: [
    {
      id: 'n-inverse',
      title: 'Inverse operations',
      summary: 'Addition undoes subtraction, multiplication undoes division.',
      keyPoints: ['Do the same to both sides'],
      keywords: ['inverse', 'undo', 'operation'],
    },
    {
      id: 'n-distribute',
      title: 'Distributing',
      summary: 'a(b + c) = ab + ac.',
      keyPoints: ['Multiply every term in the bracket'],
      keywords: ['bracket', 'parenthesis', 'distribute'],
    },
    {
      id: 'n-check',
      title: 'Checking a solution',
      summary: 'Substitute the value back into the original equation.',
      keyPoints: [],
      keywords: ['check', 'substitute', 'verify'],
    },
  ],
  prerequisites: [
    {
      id: 'p-order',
      title: 'Order of operations',
      content: 'Brackets, powers, multiply/divide, add/subtract.',
      fromTopic: 'Arithmetic',
      keywords: ['order', 'pemdas', 'bodmas'],
    },
  ],
  falseClaims: [
    {
      id: 'f-one-side',
      claim: 'You can divide only one side of an equation',
      counterexample: '2x = 6: dividing only the left gives x = 6, but 2·6 = 12, not 6.',
      why: 'Both sides must stay equal.',
      keywords: ['divide', 'side', 'one'],
    },
  ],
  misconceptions: [],
  quiz: [],
};

describe('plainMath', () => {
  it('formats powers, roots, arrows and products', () => {
    expect(plainMath('x^2 - 4 = 0')).toBe('x² − 4 = 0');
    expect(plainMath('sqrt(9) = 3')).toBe('√9 = 3');
    expect(plainMath('sqrt(x + 1)')).toBe('√(x + 1)');
    expect(plainMath('-> x = 2')).toBe('→ x = 2');
    expect(plainMath('3*x')).toBe('3×x');
    expect(plainMath('2 * 3')).toBe('2 × 3');
    expect(plainMath('= 3 x x + 3 x 4')).toBe('= 3 × x + 3 × 4');
    expect(plainMath('2x + 3 = 7')).toBe('2x + 3 = 7');
  });
  it('keeps hyphens inside words but converts minus signs', () => {
    expect(plainMath('step-by-step')).toBe('step-by-step');
    expect(plainMath('x-4')).toBe('x−4');
    expect(plainMath('2(x - 4) = -3')).toBe('2(x − 4) = −3');
    expect(plainMath('(x+1)-2')).toBe('(x+1)−2');
  });
  it('strips LaTeX', () => {
    expect(plainMath('$x^2$ \\times 3')).toBe('x² × 3');
    expect(plainMath('\\sqrt{16}')).toBe('√16');
  });
});

describe('privacy counter', () => {
  it('counts UTF-8 bytes, not characters', () => {
    expect(utf8Bytes('abc')).toBe(3);
    expect(utf8Bytes('x²')).toBe(3);
    expect(utf8Bytes('→')).toBe(3);
    expect(jsonBytes({ a: 1 })).toBe(7);
  });
  it('sums and formats', () => {
    const items: OutgoingItem[] = [
      { ts: 1, type: 'ai_cloud', bytes: 1200, reason: 'Cloud fallback' },
      { ts: 2, type: 'event', bytes: 90, reason: 'Anonymous event' },
    ];
    expect(totalBytes(items)).toBe(1290);
    expect(aiBytes(items)).toBe(1200);
    expect(formatBytes(0)).toBe('0 bytes');
    expect(formatBytes(1)).toBe('1 byte');
    expect(formatBytes(1290)).toBe('1.3 KB');
  });
});

describe('effort gate', () => {
  it('locks hints until a real attempt', () => {
    let p = initialProgress();
    expect(unlockedLevel(p, 3)).toBe(0);
    expect(canGetHint(p, 3)).toBe(false);
    expect(hintGateReason(p, 3)).toMatch(/first step/);
    p = withWork(p, '3x =   ');
    expect(canGetHint(p, 3)).toBe(false);
    p = withWork(p, '3x + 5 = 20\n3x = 15');
    expect(unlockedLevel(p, 3)).toBe(1);
  });
  it('needs a new attempt for each next level', () => {
    let p = withWork(initialProgress(), '3x + 5 = 20\n3x = 25');
    p = withHintShown(p, 1, '3x + 5 = 20\n3x = 25');
    expect(unlockedLevel(p, 3)).toBe(1);
    expect(canGetHint(p, 3)).toBe(false);
    p = withWork(p, '3x + 5 = 20\n3x = 25');
    expect(canGetHint(p, 3)).toBe(false);
    p = withWork(p, '3x + 5 = 20\n3x = 15');
    expect(unlockedLevel(p, 3)).toBe(2);
  });
  it('"Check my work" counts as an attempt', () => {
    const p = withCheck(initialProgress(), '3x');
    expect(unlockedLevel(p, 3)).toBe(1);
  });
  it('respects the teacher maximum', () => {
    let p = withWork(initialProgress(), 'n = 8, loop runs n times');
    p = withHintShown(p, 1, 'x');
    p = withCheck(p, 'more work');
    expect(unlockedLevel(p, 1)).toBe(1);
    expect(canGetHint(p, 1)).toBe(false);
    expect(hintGateReason(p, 1)).toMatch(/all the hints/);
  });
});

describe('retrieval', () => {
  it('tokenizes with stop words and plural stemming', () => {
    expect(tokenize('What are the inverse operations?')).toEqual(['inverse', 'operation']);
  });
  it('finds the relevant notion and false claim', () => {
    const items = collectItems({ courses: [course], exercise, unlockedHintLevel: 0 });
    const top = retrieve('can I divide only one side?', items);
    expect(top[0].id).toBe('f-one-side');
    const top2 = retrieve('how do I undo an operation', items);
    expect(top2.map((t) => t.id)).toContain('n-inverse');
  });
  it('only includes unlocked hints', () => {
    const items0 = collectItems({ courses: [course], exercise, unlockedHintLevel: 0 });
    expect(items0.some((i) => i.kind === 'hint')).toBe(false);
    const items2 = collectItems({ courses: [course], exercise, unlockedHintLevel: 2 });
    expect(items2.filter((i) => i.kind === 'hint').map((i) => i.id)).toEqual(['ex1-h1', 'ex1-h2']);
  });
  it('returns at most k items and nothing for an empty query', () => {
    const items = collectItems({ courses: [course], exercise, unlockedHintLevel: 3 });
    expect(retrieve('divide subtract inverse check bracket order', items, 4)).toHaveLength(4);
    expect(retrieve('the and of', items)).toEqual([]);
  });
});

describe('policy enforcement', () => {
  const ctx = (over: Partial<EnforceContext> = {}): EnforceContext => ({
    mode: 'assignment',
    validIds: new Set(['n-inverse', 'f-one-side', 'ex1-h1', 'ex1-h2', 'ex1-m1']),
    exercise,
    unlockedLevel: 1,
    shownLevel: 0,
    maxHints: 3,
    ...over,
  });
  const reply = (r: Partial<TutorReply>): TutorReply => ({
    kind: 'recall',
    message: 'Inverse operations undo each other.',
    sources: ['n-inverse'],
    confidence: 0.9,
    ...r,
  });

  it('detects final results', () => {
    expect(looksLikeFinalResult('x = 5')).toBe(true);
    expect(looksLikeFinalResult('→ x = -2.5')).toBe(true);
    expect(looksLikeFinalResult('So the answer is 12')).toBe(true);
    expect(looksLikeFinalResult('3x = 15')).toBe(false);
    expect(looksLikeFinalResult('Subtract 5 from both sides')).toBe(false);
  });
  it('flags hints that seem to give the final answer', () => {
    expect(hintSuspectsFinalAnswer('Divide by 3 to get x = 5.')).toBe(true);
    expect(hintSuspectsFinalAnswer('The answer is 7')).toBe(true);
    expect(hintSuspectsFinalAnswer('Subtract 5 from both sides.')).toBe(false);
    expect(hintSuspectsFinalAnswer('Write 3x = 20 - 5 first')).toBe(false);
  });
  it('drops unknown sources and turns sourceless replies into out_of_scope', () => {
    const r1 = enforce(reply({ sources: ['n-inverse', 'made-up'] }), ctx());
    expect(r1.reply.sources).toEqual(['n-inverse']);
    const r2 = enforce(reply({ sources: ['made-up'] }), ctx());
    expect(r2.reply.kind).toBe('out_of_scope');
    expect(r2.offerSendToTeacher).toBe(true);
  });
  it('lets refusals and questions through without sources', () => {
    expect(enforce(reply({ kind: 'refusal', sources: [] }), ctx()).reply.kind).toBe('refusal');
    expect(enforce(reply({ kind: 'question', sources: [] }), ctx()).reply.kind).toBe('question');
  });
  it('downgrades explanations in assignment mode only', () => {
    const long = 'First sentence. Second sentence. Third sentence.';
    const r = enforce(reply({ kind: 'explanation', message: long }), ctx());
    expect(r.reply.kind).toBe('recall');
    expect(r.reply.message).toBe('First sentence. Second sentence.');
    expect(enforce(reply({ kind: 'explanation', message: long }), ctx({ mode: 'revision' })).reply.kind).toBe(
      'explanation',
    );
  });
  it('trims sheets and removes final-result lines in assignment mode', () => {
    const r = enforce(
      reply({
        sheet: {
          title: 'Steps',
          lines: [
            { text: '3x + 5 = 20', kind: 'write' },
            { text: '3x = 15', kind: 'write' },
            { text: 'divide by 3', kind: 'note' },
            { text: 'check', kind: 'note' },
            { text: 'more', kind: 'note' },
            { text: 'x = 5', kind: 'write' },
          ],
        },
      }),
      ctx(),
    );
    expect(r.reply.sheet?.lines).toHaveLength(4);
    expect(r.reply.sheet?.lines.some((l) => l.text === 'x = 5')).toBe(false);
  });
  it('blocks a message that states the final answer', () => {
    const r = enforce(reply({ message: 'Good. So the answer is x = 5.' }), ctx());
    expect(r.reply.kind).toBe('hint');
    expect(r.reply.message).toBe(exercise.hints[0].text);
    expect(r.actions).toContain('message_final_answer_blocked');
  });
  it('locks hints before the effort gate and clamps levels after', () => {
    const locked = enforce(reply({ kind: 'hint', hintLevel: 1, sources: ['ex1-h1'] }), ctx({ unlockedLevel: 0 }));
    expect(locked.reply.kind).toBe('question');
    const clamped = enforce(
      reply({ kind: 'hint', hintLevel: 3, message: 'Divide by 3 now.', sources: ['ex1-h1'] }),
      ctx({ unlockedLevel: 2 }),
    );
    expect(clamped.reply.hintLevel).toBe(2);
    expect(clamped.reply.message).toBe(exercise.hints[1].text);
  });
  it('flags low confidence', () => {
    const r = enforce(reply({ confidence: 0.2 }), ctx());
    expect(r.reply.message).toMatch(/Not sure\? Ask your teacher\./);
    expect(r.offerSendToTeacher).toBe(true);
  });
  it('falls back to the next unlocked teacher hint, or a neutral message', () => {
    expect(safeFallback({ mode: 'assignment', exercise, unlockedLevel: 2, shownLevel: 1 }).message).toBe(
      exercise.hints[1].text,
    );
    expect(safeFallback({ mode: 'assignment', exercise, unlockedLevel: 0, shownLevel: 0 }).message).toBe(
      FALLBACK_MESSAGE,
    );
  });
  it('cuts sentences', () => {
    expect(firstSentences('A. B? C!', 2)).toBe('A. B?');
  });
});
