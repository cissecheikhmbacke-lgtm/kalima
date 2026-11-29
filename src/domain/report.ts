/*
  report.ts: turns anonymous events into class-level numbers for the teacher report.
  Pure functions, no names, no free text: only counts per exercise, level and mistake.
*/
import type { EventDoc, QuizResultDoc } from '../data/remote';
import type { PackDoc } from './schemas';

export type ClassReport = {
  sessions: number;
  hints: number;
  checks: number;
  guardBlocked: number;
  refusals: number;
  questions: number;
  hintsByExercise: Array<{ id: string; title: string; levels: [number, number, number] }>;
  topMistakes: Array<{ id: string; label: string; exercise: string; count: number }>;
  quiz: { attempts: number; max: number; histogram: number[]; average: number | null };
};

export function buildReport(events: EventDoc[], quiz: QuizResultDoc[], packs: PackDoc[], questionCount: number): ClassReport {
  const exTitle = new Map<string, string>();
  const mistake = new Map<string, { label: string; exercise: string }>();
  const order: string[] = [];
  for (const p of packs)
    if (p.kind === 'assignment')
      for (const e of p.content.exercises) {
        exTitle.set(e.id, e.title);
        order.push(e.id);
        e.misconceptions.forEach((m) => mistake.set(m.id, { label: m.pattern, exercise: e.title }));
      }
    else p.content.misconceptions.forEach((m) => mistake.set(m.id, { label: m.description, exercise: p.title }));

  const sessions = new Set(events.map((e) => e.session));
  const levels = new Map<string, [number, number, number]>();
  const mistakes = new Map<string, number>();
  let hints = 0,
    checks = 0,
    guard = 0,
    refusals = 0;
  for (const e of events) {
    if (e.type === 'hint_used' && e.exerciseId && e.level && e.level >= 1 && e.level <= 3) {
      hints++;
      const l = levels.get(e.exerciseId) ?? [0, 0, 0];
      l[e.level - 1]++;
      levels.set(e.exerciseId, l);
    } else if (e.type === 'check_work') checks++;
    else if (e.type === 'guard_blocked') guard++;
    else if (e.type === 'refusal') refusals++;
    else if (e.type === 'misconception' && e.misconceptionId) mistakes.set(e.misconceptionId, (mistakes.get(e.misconceptionId) ?? 0) + 1);
  }
  const max = quiz.reduce((m, q) => Math.max(m, q.max), 0) || 5;
  const histogram = Array.from({ length: max + 1 }, () => 0);
  quiz.filter((q) => q.max === max).forEach((q) => histogram[Math.min(max, Math.max(0, q.score))]++);
  const attempts = histogram.reduce((a, b) => a + b, 0);
  return {
    sessions: sessions.size,
    hints,
    checks,
    guardBlocked: guard,
    refusals,
    questions: questionCount,
    hintsByExercise: order.map((id) => ({ id, title: exTitle.get(id)!, levels: levels.get(id) ?? [0, 0, 0] })),
    topMistakes: [...mistakes.entries()]
      .map(([id, count]) => ({ id, count, label: mistake.get(id)?.label ?? id, exercise: mistake.get(id)?.exercise ?? '' }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    quiz: {
      attempts,
      max,
      histogram,
      average: attempts ? histogram.reduce((s, n, score) => s + n * score, 0) / attempts : null,
    },
  };
}

/** The prompt for the cloud summary: aggregated numbers only, never student text. */
export function summaryPrompt(r: ClassReport, className: string, teacherName: string): string {
  return [
    `You help ${teacherName}, a teacher, prepare tomorrow's lesson for the class "${className}".`,
    'Below are ANONYMOUS, AGGREGATED numbers from the AI tutor. Write 4 to 6 sentences in plain English:',
    'what went well, where students struggled (name the exercises and mistakes), then a final sentence starting with "What to re-teach tomorrow:".',
    'Never mention individual students, grades or rankings. No lists, no headings, no markdown.',
    `Sessions: ${r.sessions}. Hints used: ${r.hints}. "Check my work" requests: ${r.checks}. Attempts to get the answer refused: ${r.refusals}. Replies blocked by the answer guard: ${r.guardBlocked}. Questions sent to the teacher: ${r.questions}.`,
    'Hints by exercise (level 1 / level 2 / level 3):',
    ...r.hintsByExercise.map((h) => `- ${h.title}: ${h.levels.join(' / ')}`),
    'Most frequent mistakes spotted:',
    ...(r.topMistakes.length ? r.topMistakes.map((m) => `- ${m.exercise}: the student ${m.label} (${m.count} times)`) : ['- none']),
    r.quiz.attempts ? `Practice quiz: ${r.quiz.attempts} attempts, average ${r.quiz.average!.toFixed(1)} / ${r.quiz.max}.` : 'Practice quiz: no attempts yet.',
  ].join('\n');
}
