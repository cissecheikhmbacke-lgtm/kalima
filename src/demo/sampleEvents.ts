/*
  sampleEvents.ts: simulated anonymous events for the demo class report.

  A teacher who opens the demo class has no students yet, so the Report tab offers
  "Show sample data": what a period of 24 students might look like after one assignment.
  Generated deterministically (a seeded random) and clearly labeled as sample data in the UI.
*/
import type { EventDoc, QuestionDoc, QuizResultDoc } from '../data/remote';

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function sampleClassData(): { events: EventDoc[]; questions: QuestionDoc[]; quiz: QuizResultDoc[] } {
  const r = rng(42);
  const events: EventDoc[] = [];
  const base = Date.now() - 1000 * 60 * 60 * 20;
  const ex = [
    { id: 'alg-ex1', p: [0.45, 0.2, 0.05], m: ['alg-ex1-m-sign', 'alg-ex1-m-divide-first'] },
    { id: 'alg-ex2', p: [0.75, 0.55, 0.3], m: ['alg-ex2-m-partial', 'alg-ex2-m-negative', 'alg-ex2-m-move-sign'] },
    { id: 'alg-ex3', p: [0.6, 0.35, 0.15], m: ['alg-ex3-m-fee-times', 'alg-ex3-m-forget-fee'] },
  ];
  for (let s = 0; s < 24; s++) {
    const session = `sample-${s}`;
    const ts = base + s * 90_000;
    events.push({ packId: 'alg-hw-linear-1', type: 'session_start', ts, session });
    for (const e of ex) {
      events.push({ packId: 'alg-hw-linear-1', exerciseId: e.id, type: 'check_work', ts, session });
      for (let lvl = 1; lvl <= 3; lvl++) if (r() < e.p[lvl - 1]) events.push({ packId: 'alg-hw-linear-1', exerciseId: e.id, type: 'hint_used', level: lvl, ts, session });
      for (const m of e.m) if (r() < (m.endsWith('partial') || m.endsWith('sign') ? 0.45 : 0.18)) events.push({ packId: 'alg-hw-linear-1', exerciseId: e.id, type: 'misconception', misconceptionId: m, ts, session });
      if (r() < 0.12) events.push({ packId: 'alg-hw-linear-1', exerciseId: e.id, type: 'refusal', ts, session });
    }
    if (r() < 0.08) events.push({ packId: 'alg-hw-linear-1', exerciseId: 'alg-ex2', type: 'guard_blocked', ts, session });
    events.push({ packId: 'alg-hw-linear-1', type: 'session_finish', ts: ts + 1_800_000, session });
  }
  const questions: QuestionDoc[] = [
    { id: 'sq1', packId: 'alg-hw-linear-1', exerciseId: 'alg-ex2', text: 'Why does the minus in front of 4 become −8 and not −4?', ts: base + 3_000_000 },
    { id: 'sq2', packId: 'alg-hw-linear-1', exerciseId: 'alg-ex2', text: 'If I get −x = −3, is the answer negative?', ts: base + 3_400_000 },
    { id: 'sq3', packId: 'alg-hw-linear-1', exerciseId: 'alg-ex3', text: 'Do we have to write the equation or can we just find the number?', ts: base + 3_900_000 },
  ];
  const scores = [5, 4, 4, 3, 5, 2, 4, 3, 3, 4, 5, 1, 4, 3];
  const quiz: QuizResultDoc[] = scores.map((score, i) => ({ packId: 'alg-course-linear', quizId: 'alg-course-linear-quiz', score, max: 5, ts: base + i * 60_000 }));
  return { events, questions, quiz };
}
