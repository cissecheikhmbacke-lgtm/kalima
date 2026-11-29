/*
  Conversation.tsx: the chat column. Student messages on the right, tutor messages on
  the left with what kind of help it is, where it was computed (On-device / Cloud) and
  which pack items it used. Counterexamples are a highlighted line, not a sheet.
*/
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  RotateCw,
  Cloud,
  Cpu,
  FileText,
  HelpCircle,
  Lightbulb,
  ListChecks,
  MessageCircleQuestion,
  NotebookPen,
  Send,
  ShieldCheck,
  Split,
} from 'lucide-react';
import { Button, Chip, TypingDots, cx } from '../../ui/components';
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
  openSheetId: string | null;
};

const KIND: Record<TutorReply['kind'], { label: string; icon: typeof Lightbulb }> = {
  hint: { label: 'Hint', icon: Lightbulb },
  recall: { label: 'Reminder', icon: BookMarked },
  question: { label: 'Question', icon: MessageCircleQuestion },
  counterexample: { label: 'Counterexample', icon: Split },
  step_feedback: { label: 'Feedback on your work', icon: ListChecks },
  explanation: { label: 'Explanation', icon: FileText },
  refusal: { label: 'Hints, not answers', icon: ShieldCheck },
  out_of_scope: { label: 'Not in the course', icon: HelpCircle },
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
  // Scroll the conversation itself (not the page) to the newest message.
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
  }, [p.messages.length, p.busy]);

  return (
    <div className="convo" aria-live="polite">
      <div className="msg msg--tutor msg--intro">
        <div className="msg__meta">
          <span className="msg__who">Kalima</span>
        </div>
        <div className="msg__body">
          {p.isAssignment ? (
            <>
              <p>
                Hi! I give <strong>hints, not answers</strong>. Write your steps in the work box, then ask me anything
                about {p.exerciseTitle ? p.exerciseTitle.split('·')[0].trim().toLowerCase() : 'this exercise'}.
              </p>
              <p className="small muted" style={{ marginTop: 6 }}>
                Hints unlock after you try: {p.maxHints} for each exercise. "Check my work" looks at every line you wrote.
              </p>
            </>
          ) : (
            <p>
              Revision time. Ask me to explain anything from {p.teacherName}'s course, pick a notion on the left to see it
              worked out on paper, or try the practice quiz.
            </p>
          )}
        </div>
      </div>

      {p.messages.map((m) =>
        m.role === 'student' ? (
          <div key={m.id} className="msg msg--student">
            <div className="msg__body">
              {m.action === 'check' && <ListChecks size={15} aria-hidden style={{ marginRight: 6, verticalAlign: -2 }} />}
              {m.action === 'hint' && <Lightbulb size={15} aria-hidden style={{ marginRight: 6, verticalAlign: -2 }} />}
              {m.text}
            </div>
          </div>
        ) : (
          m.reply ? (
            <TutorMessage key={m.id} m={m} titles={titles} maxHints={p.maxHints} onOpenSheet={p.onOpenSheet} onSend={p.onSend} sheetOpen={p.openSheetId === m.id} online={device.online} />
          ) : (
            <ErrorMessage key={m.id} m={m} onRetry={p.onRetry} disabled={!!p.busy} isLast={m.id === p.messages[p.messages.length - 1]?.id} />
          )
        ),
      )}

      {p.busy && (
        <div className="msg msg--tutor msg--typing">
          <div className="msg__meta">
            <span className="msg__who">Kalima</span>
            <span className="tiny muted">{p.busy === 'check' ? 'reading your work' : p.busy === 'paper' ? 'writing on paper' : 'thinking'}</span>
          </div>
          <TypingDots />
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
      <div className="msg__meta">
        <span className="msg__who">Kalima</span>
      </div>
      <div className="msg__body">
        <AlertTriangle size={16} aria-hidden style={{ verticalAlign: -3, marginRight: 6 }} />
        {m.text}
      </div>
      {m.retry && isLast && (
        <div className="msg__foot">
          <Button size="sm" variant="secondary" icon={RotateCw} disabled={disabled || left > 0} onClick={() => onRetry(m)} data-testid="retry">
            {left > 0 ? `Try again in ${left} s` : 'Try again'}
          </Button>
        </div>
      )}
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
}: {
  m: ChatMessage;
  titles: Map<string, string>;
  maxHints: number;
  onOpenSheet: (m: ChatMessage) => void;
  onSend: (m: ChatMessage) => void;
  sheetOpen: boolean;
  online: boolean;
}) {
  const r = m.reply!;
  const k = KIND[r.kind];
  const hasSheet = Boolean(r.sheet && (r.sheet.lines.length || r.sheet.annotations?.length));
  const isCounter = r.kind === 'counterexample';
  const [firstLine, ...rest] = isCounter ? splitCounter(r.message) : [r.message];
  return (
    <div className={cx('msg msg--tutor', `msg--${r.kind}`)} data-testid="tutor-msg" data-kind={r.kind}>
      <div className="msg__meta">
        <span className="msg__who">Kalima</span>
        <span className="msg__kind">
          <k.icon size={13} aria-hidden />
          {r.kind === 'hint' && r.hintLevel ? `Hint ${r.hintLevel} of ${maxHints}` : k.label}
        </span>
        <span className="grow" />
        {m.source === 'on_device' && <Chip tone="sage" icon={Cpu} className="msg__src">On-device</Chip>}
        {m.source === 'in_cloud' && (
          <Chip icon={Cloud} className="msg__src" title={m.sourceReason} data-testid="msg-source">
            Cloud{m.sourceReason && <span className="muted"> · {m.sourceReason}</span>}
          </Chip>
        )}
        {m.source === 'fallback' && <Chip tone="quiet" icon={BookMarked} className="msg__src">Teacher's hint</Chip>}
      </div>
      <div className="msg__body">
        {m.notice && (
          <p className="small muted" data-testid="msg-notice" style={{ marginBottom: 6 }}>
            <AlertTriangle size={13} aria-hidden style={{ verticalAlign: '-2px', marginRight: 4 }} />
            {m.notice}
          </p>
        )}
        {isCounter ? (
          <>
            <p className="msg__counter">{firstLine}</p>
            {rest.length > 0 && <p style={{ marginTop: 6 }}>{rest.join(' ')}</p>}
          </>
        ) : (
          <p>{r.message}</p>
        )}
      </div>
      {(r.sources.length > 0 || hasSheet || m.offerSendToTeacher) && (
        <div className="msg__foot">
          {r.sources.slice(0, 3).map((s) => (
            <Chip key={s} tone="tag">{titles.get(s) ?? s}</Chip>
          ))}
          <span className="grow" />
          {hasSheet && !sheetOpen && (
            <Button variant="ghost" size="sm" icon={NotebookPen} onClick={() => onOpenSheet(m)}>
              {r.sheet?.annotations?.length ? 'See it on your work' : 'Open on paper'}
            </Button>
          )}
          {m.offerSendToTeacher &&
            (m.sentToTeacher ? (
              <span className="tiny muted">{online ? 'Sent to your teacher' : "Will be sent when you're online"}</span>
            ) : (
              <Button variant="ghost" size="sm" icon={Send} onClick={() => onSend(m)} data-testid="send-teacher">
                Send to teacher
              </Button>
            ))}
        </div>
      )}
    </div>
  );
}

/** "And with x = 2? 2/2 + 2/2 = 2 ..." → the question line is highlighted on its own. */
function splitCounter(text: string): string[] {
  const m = text.match(/^(.*?[?.!])\s+(.*)$/s);
  return m ? [m[1], m[2]] : [text];
}
