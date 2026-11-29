/*
  Recap.tsx: "Finish session" → a recap card (spec 7.3, task 17).

  The facts come from the session itself (no AI): exercises worked on without hints,
  where hints were needed, mistakes the tutor spotted, and notions to review with links
  to the revision pack. Then a two-sentence encouragement is written by the model
  ON DEVICE first (same policy as the tutor), from those facts only: no student text is
  put in the prompt.
*/
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, Cloud, Cpu, Lightbulb, PencilLine, RotateCcw, ThumbsUp } from 'lucide-react';
import { Button, Chip, TypingDots } from '../../ui/components';
import type { SessionRecord } from '../../data/db';
import type { CoursePack, PackDoc } from '../../domain/schemas';
import { AiTimeoutError, DEVICE_TOO_SLOW, LOCAL_TIMEOUT_MS, generateLocalFirst } from '../../ai/call';
import { utf8Bytes } from '../../domain/privacy';
import { InferenceMode, inferenceModeFor, textModel } from '../../ai/models';
import { getDeviceState } from '../../ai/device';
import type { CallLog } from '../../ai/tutor';
import { collectItems, retrieve } from '../../domain/retrieval';
import { useJoinedClass } from './useJoined';

export type RecapData = {
  alone: string[];
  hinted: Array<{ title: string; levels: number }>;
  mistakes: string[];
  notions: Array<{ id: string; title: string }>;
  questionsAsked: number;
};

export function computeRecap(rec: SessionRecord, pack: PackDoc, courses: CoursePack[]): RecapData {
  const alone: string[] = [];
  const hinted: RecapData['hinted'] = [];
  const mistakes = new Set<string>();
  const notionIds = new Set<string>();
  const notionTitle = new Map<string, string>();
  courses.forEach((c) => c.notions.forEach((n) => notionTitle.set(n.id, n.title)));

  if (pack.kind === 'assignment') {
    for (const e of pack.content.exercises) {
      const p = rec.progress[e.id];
      const w = (rec.work[e.id] ?? '').trim();
      if (p?.shownLevel) hinted.push({ title: e.title, levels: p.shownLevel });
      else if (w.length >= 12) alone.push(e.title);
      for (const m of rec.messages)
        if (m.exerciseId === e.id && m.reply?.misconceptionId) {
          const mm = e.misconceptions.find((x) => x.id === m.reply!.misconceptionId);
          if (mm) {
            mistakes.add(mm.pattern);
            // Map the mistake to the course notion that explains it.
            const top = retrieve(`${mm.targetedHint} ${mm.pattern} ${mm.keywords.join(' ')}`, collectItems({ courses }), 4).find((i) => i.kind === 'notion');
            if (top) notionIds.add(top.id);
          }
        }
    }
  }
  for (const m of rec.messages) m.reply?.sources.forEach((s) => notionTitle.has(s) && notionIds.add(s));
  return {
    alone,
    hinted,
    mistakes: [...mistakes],
    notions: [...notionIds].slice(0, 4).map((id) => ({ id, title: notionTitle.get(id)! })),
    questionsAsked: rec.messages.filter((m) => m.role === 'student' && m.action === 'ask').length,
  };
}

export function recapPrompt(d: RecapData, isAssignment: boolean): string {
  return [
    'Write a short, warm recap for a student who just finished a study session. Two sentences, at most 45 words, plain English, no lists, no emoji.',
    'Be specific and encouraging. Never mention grades. Do not invent facts.',
    `Session facts:`,
    isAssignment ? `- Exercises worked on without hints: ${d.alone.join('; ') || 'none'}` : '',
    isAssignment ? `- Exercises where hints helped: ${d.hinted.map((h) => `${h.title} (${h.levels} hint${h.levels > 1 ? 's' : ''})`).join('; ') || 'none'}` : '',
    `- Mistakes spotted: ${d.mistakes.join('; ') || 'none'}`,
    `- Notions to review: ${d.notions.map((n) => n.title).join('; ') || 'none'}`,
    `- Questions asked: ${d.questionsAsked}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function Recap({
  rec,
  pack,
  courses,
  onBack,
  onNew,
  onFinished,
  update,
  recordCalls,
}: {
  rec: SessionRecord;
  pack: PackDoc;
  courses: CoursePack[];
  onBack: () => void;
  onNew: () => void;
  onFinished: () => void;
  update: (fn: (r: SessionRecord) => SessionRecord) => void;
  /** Adds a cloud recap call to the privacy counter. */
  recordCalls: (calls: CallLog[], deviceState: string) => void;
}) {
  const data = useMemo(() => computeRecap(rec, pack, courses), [rec, pack, courses]);
  const { joined } = useJoinedClass(rec.classId);
  const revision = joined?.packs.find((p) => p.kind === 'course');
  const [summary, setSummary] = useState<{ text: string; source: string; reason?: string } | null | 'busy'>('busy');
  const [timedOut, setTimedOut] = useState(false);
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    if (!rec.finishedAt) {
      update((r) => ({ ...r, finishedAt: Date.now() }));
      onFinished();
    }
    // On device first, with a 15 s deadline. On timeout: cloud retry ("prefer on device"),
    // or no AI summary at all ("strict"): the facts below never need the model.
    const strict = pack.policy.inference === 'strict_on_device';
    const device = getDeviceState().availability;
    const prompt = recapPrompt(data, pack.kind === 'assignment');
    generateLocalFirst(textModel(inferenceModeFor(pack.policy)), () => textModel(InferenceMode.ONLY_IN_CLOUD), prompt, {
      timeoutMs: strict || device === 'available' ? LOCAL_TIMEOUT_MS.recap : undefined,
      strict,
    })
      .then((r) => {
        recordCalls(
          [{ purpose: 'recap', source: r.source, bytesSent: r.bytesSent, ms: r.ms, promptBytes: utf8Bytes(prompt), fallbackReason: r.fallbackReason }],
          device,
        );
        setSummary({ text: r.text.trim(), source: r.source, reason: r.fallbackReason === 'device_timeout' ? DEVICE_TOO_SLOW : undefined });
      })
      .catch((e) => {
        setTimedOut(e instanceof AiTimeoutError);
        setSummary(null);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="recap" data-testid="recap">
      <div className="recap__card">
        <div className="eyebrow">Session recap</div>
        <h2 className="display recap__title">Nice work on “{pack.title}”.</h2>
        <div className="recap__summary">
          {summary === 'busy' ? (
            <TypingDots label="Writing your recap" />
          ) : summary ? (
            <>
              <p>{summary.text}</p>
              <Chip tone={summary.source === 'on_device' ? 'sage' : 'default'} icon={summary.source === 'on_device' ? Cpu : Cloud} title={summary.reason}>
                {summary.source === 'on_device' ? 'Written on this device' : 'Written in the cloud'}
                {summary.reason && <span className="muted"> · {summary.reason}</span>}
              </Chip>
            </>
          ) : (
            <p className="muted">
              {timedOut ? 'The on-device AI is taking too long to write a summary. ' : ''}Here is what you did in this session.
            </p>
          )}
        </div>

        <div className="recap__grid">
          {pack.kind === 'assignment' && (
            <>
              <RecapBlock icon={ThumbsUp} title="On your own" empty="Write your steps in the work box: exercises you work on without hints show up here.">
                {data.alone.map((t) => <li key={t}>{t}</li>)}
              </RecapBlock>
              <RecapBlock icon={Lightbulb} title="Where hints helped" empty="No hints used. Good sign, or time to try one more exercise.">
                {data.hinted.map((h) => (
                  <li key={h.title}>
                    {h.title} <span className="muted">· {h.levels} hint{h.levels > 1 ? 's' : ''}</span>
                  </li>
                ))}
              </RecapBlock>
            </>
          )}
          <RecapBlock icon={PencilLine} title="Mistakes to watch" empty="The tutor didn't spot any known mistake.">
            {data.mistakes.map((m) => <li key={m}>{m.charAt(0).toUpperCase() + m.slice(1)}</li>)}
          </RecapBlock>
          <RecapBlock icon={BookOpen} title="Notions to review" empty="Nothing in particular. Try the practice quiz to check.">
            {data.notions.map((n) => (
              <li key={n.id}>
                {revision ? <Link to={`/learn/${rec.classId}/${revision.id}`}>{n.title}</Link> : n.title}
              </li>
            ))}
          </RecapBlock>
        </div>
        <p className="tiny muted" style={{ marginTop: 16 }}>This recap stays on your computer. Your teacher only sees anonymous totals for the class.</p>
        <div className="row wrap" style={{ marginTop: 20 }}>
          <Button variant="secondary" icon={ArrowLeft} onClick={onBack}>Back to the session</Button>
          <Button variant="secondary" icon={RotateCcw} onClick={onNew}>Start a new session</Button>
          <Link to={`/learn/${rec.classId}`} className="k-btn k-btn--primary">Back to class</Link>
        </div>
      </div>
    </div>
  );
}

function RecapBlock({ icon: Icon, title, empty, children }: { icon: typeof BookOpen; title: string; empty: string; children: React.ReactNode }) {
  const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <div className="recap__block">
      <h3><Icon size={16} aria-hidden /> {title}</h3>
      {has ? <ul>{children}</ul> : <p className="small muted">{empty}</p>}
    </div>
  );
}
