/*
  Conversation.tsx: the thread of the workspace (design section 4). Student messages are
  grey bubbles on the right. Tutor messages have no bubble: the small logo, the text, then
  chips: what kind of help it is ("Hint 1 of 3", or "Step 2 of 4" for a board in revision),
  the concept it used, and where it was computed ("On device" or "Cloud").
  Counterexamples are a highlighted line. Replies with something on the board offer
  "Open on the board".
*/
import { GENERAL_CHIP } from '../../domain/general';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Term } from '../../ui/Term';
import { AlertTriangle, BookMarked, Cloud, Cpu, ListChecks, Lightbulb, NotebookPen, PencilLine, RotateCw, Send } from 'lucide-react';
import { Button, TypingDots, cx } from '../../ui/components';
import { LogoMark } from '../../ui/Logo';
import type { ChatMessage } from '../../data/db';
import type { CoursePack, PackDoc, TutorReply } from '../../domain/schemas';
import { useDevice } from '../../ai/device';

type Props = {
  messages: ChatMessage[];
  busy: string | null;
  isAssignment: boolean;
  maxHints: number;
  teacherName: string;
  exerciseTitle?: string;
  packs: PackDoc[];
  courses: CoursePack[];
  onOpenSheet: (m: ChatMessage) => void;
  onSend: (m: ChatMessage) => void;
  onRetry: (m: ChatMessage) => void;
  /** Opens the course document at the passage a reply comes from (A6). */
  onOpenSource?: (source: string) => void;
  openSheetId: string | null;
  /** Board progress of a reply: lines shown so far and in total (for "Step n of m"). */
  stepOf?: (m: ChatMessage) => { shown: number; total: number } | null;
  /** Shown above the first message (exercise card, course outline). */
  top?: ReactNode;
};

const KIND: Record<TutorReply['kind'], string> = {
  hint: 'Hint',
  recall: 'Reminder',
  question: 'Question',
  counterexample: 'Counterexample',
  step_feedback: 'Feedback on your work',
  explanation: 'Explanation',
  refusal: 'Your turn',
  out_of_scope: 'Not in the course',
};

/** Item id → short title, for the source tags under a reply. */
function useTitles(packs: PackDoc[], courses: CoursePack[]) {
  const map = new Map<string, string>();
  for (const c of courses) {
    c.notions.forEach((n) => map.set(n.id, n.title));
    c.prerequisites.forEach((p) => map.set(p.id, p.title));
    c.falseClaims.forEach((f) => map.set(f.id, 'Common false claim'));
    c.misconceptions.forEach((m) => map.set(m.id, 'Common mistake'));
  }
  for (const p of packs)
    if (p.kind === 'assignment') {
      p.content.prerequisites.forEach((x) => map.set(x.id, x.title));
      p.content.falseClaims.forEach((f) => map.set(f.id, 'Common false claim'));
      for (const e of p.content.exercises) {
        map.set(e.id, e.title.replace(/·.*/, '').trim() + ' method');
        e.hints.forEach((h) => map.set(`${e.id}-h${h.level}`, `${e.title.split('·')[0].trim()} · hint ${h.level}`));
        e.misconceptions.forEach((m) => map.set(m.id, 'Known mistake'));
      }
    }
  return map;
}

export function Conversation(p: Props) {
  const end = useRef<HTMLDivElement>(null);
  const titles = useTitles(p.packs, p.courses);
  const device = useDevice();
  // Scroll the thread itself (not the page) to the newest message.
  useEffect(() => {
    const box = end.current?.closest('.ws-thread');
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
  }, [p.messages.length, p.busy]);
  const lastTutorId = [...p.messages].reverse().find((m) => m.role === 'tutor' && m.reply)?.id;

  return (
    <div className="convo" aria-live="polite">
      <div className="convo__mode" data-testid="mode-line">
        {p.isAssignment ? (
          <>
            <Term>Assignment</Term> · hints only
          </>
        ) : (
          <>
            <Term>Revision</Term> · full explanations
          </>
        )}
      </div>
      {p.top}

      {p.messages.length === 0 && (
        <div className="msg msg--tutor msg--intro">
          <LogoMark size={28} />
          <div className="msg__main">
            {p.isAssignment ? (
              <p>
                Hi! Write your steps on the board, then ask me anything about{' '}
                {p.exerciseTitle ? p.exerciseTitle.split('·')[0].trim().toLowerCase() : 'this exercise'}. Hints unlock after you try:{' '}
                {p.maxHints} for each exercise.
              </p>
            ) : (
              <p>
                Revision time. Ask me anything from {p.teacherName}&apos;s course, pick a notion above to see it worked out on the
                board, or try the practice quiz.
              </p>
            )}
          </div>
        </div>
      )}

      {p.messages.map((m) =>
        m.onBoard ? (
          // Asked on the sheet with the lasso (A7): a small item, the reply itself is on the board.
          <div key={m.id} className={cx('msg-board', m.role === 'tutor' && 'msg-board--tutor')} data-testid={m.role === 'tutor' ? 'board-reply' : 'board-ask'}>
            {m.role === 'student' ? (
              <>
                <PencilLine size={13} aria-hidden /> <b>Asked on the board</b>
                {m.text ? <span>“{m.text}”</span> : null}
              </>
            ) : (
              <>
                <LogoMark size={18} />
                <span>{m.text}</span>
              </>
            )}
          </div>
        ) : m.role === 'student' ? (
          <div key={m.id} className="msg msg--student">
            <div className="msg__bubble">
              {m.action === 'check' && <ListChecks size={15} aria-hidden className="msg__icon" />}
              {m.action === 'hint' && <Lightbulb size={15} aria-hidden className="msg__icon" />}
              {m.text}
            </div>
          </div>
        ) : m.reply ? (
          <TutorMessage
            key={m.id}
            m={m}
            titles={titles}
            onOpenSource={p.onOpenSource}
            maxHints={p.maxHints}
            onOpenSheet={p.onOpenSheet}
            onSend={p.onSend}
            sheetOpen={p.openSheetId === m.id}
            online={device.online}
            step={p.stepOf?.(m) ?? null}
            latest={m.id === lastTutorId}
          />
        ) : (
          <ErrorMessage key={m.id} m={m} onRetry={p.onRetry} disabled={!!p.busy} isLast={m.id === p.messages[p.messages.length - 1]?.id} />
        ),
      )}

      {p.busy && (
        <div className="msg msg--tutor msg--typing">
          <LogoMark size={28} />
          <div className="msg__main">
            <TypingDots label={p.busy === 'check' ? 'Reading your work' : p.busy === 'paper' ? 'Writing on the board' : 'Kalima is thinking'} />
          </div>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

/** An error reply. When the request can be sent again, a "Try again" button unlocks after a short wait. */
function ErrorMessage({ m, onRetry, disabled, isLast }: { m: ChatMessage; onRetry: (m: ChatMessage) => void; disabled: boolean; isLast: boolean }) {
  const wait = m.retry ? Math.max(0, Math.ceil((m.ts + m.retry.waitMs - Date.now()) / 1000)) : 0;
  const [left, setLeft] = useState(wait);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <div className="msg msg--tutor msg--error" role="alert" data-testid="error-msg">
      <LogoMark size={28} />
      <div className="msg__main">
        <p>
          <AlertTriangle size={16} aria-hidden className="msg__icon msg__icon--warn" />
          {m.text}
        </p>
        {m.retry && isLast && (
          <div className="msg__chips">
            <Button size="sm" variant="secondary" icon={RotateCw} disabled={disabled || left > 0} onClick={() => onRetry(m)} data-testid="retry">
              {left > 0 ? `Try again in ${left} s` : 'Try again'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function TutorMessage({
  m,
  titles,
  maxHints,
  onOpenSheet,
  onSend,
  sheetOpen,
  online,
  step,
  latest,
  onOpenSource,
}: {
  m: ChatMessage;
  onOpenSource?: (source: string) => void;
  titles: Map<string, string>;
  maxHints: number;
  onOpenSheet: (m: ChatMessage) => void;
  onSend: (m: ChatMessage) => void;
  sheetOpen: boolean;
  online: boolean;
  step: { shown: number; total: number } | null;
  latest: boolean;
}) {
  const r = m.reply!;
  const hasSheet = Boolean(r.sheet && (r.sheet.lines.length || r.sheet.annotations?.length || r.sheet.figure));
  const isCounter = r.kind === 'counterexample';
  const [firstLine, ...rest] = isCounter ? splitCounter(r.message) : [r.message];
  // The first chip says what kind of help this is, in the words of the mode.
  const kindChip = r.general
    ? GENERAL_CHIP
    : r.kind === 'hint' && r.hintLevel
      ? `Hint ${r.hintLevel} of ${maxHints}`
      : step && step.total > 1 && r.kind !== 'step_feedback'
        ? `Step ${step.shown} of ${step.total}`
        : KIND[r.kind];
  const conceptId = r.sources.find((s) => titles.has(s));
  const concept = conceptId ? titles.get(conceptId) : undefined;
  // Where the reply comes from in the course document (A6): its notion, else the exercise.
  const sourceId = conceptId ?? (m.source === 'pack' && m.exerciseId ? `statement:${m.exerciseId}` : undefined);
  return (
    <div className={cx('msg msg--tutor', `msg--${r.kind}`)} data-testid="tutor-msg" data-kind={r.kind}>
      <LogoMark size={28} />
      <div className="msg__main">
        {m.notice && (
          <p className="msg__notice" data-testid="msg-notice">
            <AlertTriangle size={13} aria-hidden className="msg__icon" />
            {m.notice}
          </p>
        )}
        {isCounter ? (
          <>
            <p className="msg__counter">{firstLine}</p>
            {rest.length > 0 && <p>{rest.join(' ')}</p>}
          </>
        ) : (
          <p>{r.message}</p>
        )}
        <div className="msg__chips">
          <span className={cx('chip', r.general ? 'chip--general' : 'chip--blue')} data-testid={r.general ? 'general-chip' : undefined}>
            {kindChip}
          </span>
          {concept &&
            (onOpenSource ? (
              <button type="button" className="chip chip--action" title="Open the course at this passage" onClick={() => onOpenSource(conceptId!)} data-testid="open-source">
                <BookMarked size={12} aria-hidden /> {concept}
              </button>
            ) : (
              <span className="chip">{concept}</span>
            ))}
          {m.source === 'on_device' && (
            <span className="chip" title="Computed on this computer. Nothing was sent." data-testid={latest ? 'inference-chip' : undefined}>
              <Cpu size={12} aria-hidden /> <Term>On device</Term>
            </span>
          )}
          {m.source === 'in_cloud' && (
            <span className="chip" title={m.sourceReason ?? 'Computed in the cloud'} data-testid={latest ? 'inference-chip' : 'msg-source'}>
              <Cloud size={12} aria-hidden /> <Term>Cloud</Term>
            </span>
          )}
          {m.source === 'pack' &&
            (onOpenSource && sourceId ? (
              <button type="button" className="chip chip--action" title="Written by your teacher. Open the course at this passage." onClick={() => onOpenSource(sourceId)} data-testid="from-course">
                <BookMarked size={12} aria-hidden /> From the course
              </button>
            ) : (
              <span className="chip" title="Written by your teacher in the course pack">
                <BookMarked size={12} aria-hidden /> From the course
              </span>
            ))}
          {m.source === 'fallback' && (
            <span className="chip" title="The tutor could not run, so this is your teacher's own hint">
              <BookMarked size={12} aria-hidden /> Teacher&apos;s hint
            </span>
          )}
          {hasSheet && !sheetOpen && (
            <button type="button" className="chip chip--action" onClick={() => onOpenSheet(m)} data-testid="open-on-board">
              <NotebookPen size={12} aria-hidden />
              {r.sheet?.annotations?.length ? 'See it on your work' : 'Open on the board'}
            </button>
          )}
          {m.offerSendToTeacher &&
            (m.sentToTeacher ? (
              <span className="msg__sent">{online ? 'Sent to your teacher' : 'Will be sent when you are online'}</span>
            ) : (
              <button type="button" className="chip chip--action" onClick={() => onSend(m)} data-testid="send-teacher">
                <Send size={12} aria-hidden /> Send to teacher
              </button>
            ))}
        </div>
        {m.source === 'in_cloud' && m.sourceReason && latest && (
          <p className="msg__reason" data-testid="inference-reason">
            {m.sourceReason}
          </p>
        )}
      </div>
    </div>
  );
}

/** "And with x = 2? 2/2 + 2/2 = 2 ..." → the question line is highlighted on its own. */
function splitCounter(text: string): string[] {
  const m = text.match(/^(.*?[?.!])\s+(.*)$/s);
  return m ? [m[1], m[2]] : [text];
}
