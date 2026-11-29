/*
  Questions.tsx: the questions students chose to send, grouped by exercise (spec 7.2).
  No names: Kalima never collects them.
*/
import { Inbox } from 'lucide-react';
import { EmptyState, TypingDots } from '../../ui/components';
import type { QuestionDoc } from '../../data/remote';
import type { PackDoc } from '../../domain/schemas';

export function exerciseTitles(packs: PackDoc[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const p of packs) if (p.kind === 'assignment') p.content.exercises.forEach((e) => m.set(e.id, e.title));
  return m;
}

export function Questions({ questions, packs, sample }: { questions: QuestionDoc[] | null; packs: PackDoc[]; sample?: boolean }) {
  if (!questions) return <TypingDots label="Loading questions" />;
  if (!questions.length)
    return <EmptyState icon={Inbox} title="No questions yet" text="When the tutor can't help, students can send their question to you. They show up here, grouped by exercise, without names." />;
  const titles = exerciseTitles(packs);
  const packTitle = new Map(packs.map((p) => [p.id, p.title]));
  const groups = new Map<string, QuestionDoc[]>();
  for (const q of questions) {
    const k = q.exerciseId ? titles.get(q.exerciseId) ?? q.exerciseId : packTitle.get(q.packId) ?? 'General';
    groups.set(k, [...(groups.get(k) ?? []), q]);
  }
  return (
    <div className="qgroups">
      {sample && <p className="tiny muted">Sample data</p>}
      {[...groups.entries()].map(([title, qs]) => (
        <section key={title} className="qgroup">
          <h3 className="qgroup__title">
            {title} <span className="k-count">{qs.length}</span>
          </h3>
          <ul className="qlist">
            {qs.map((q) => (
              <li key={q.id}>
                <p>{q.text}</p>
                <span className="tiny muted">{new Date(q.ts).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
