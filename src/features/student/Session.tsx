/*
  Session.tsx: the student session screen (spec 7.3), the main screen of Kalima.

  Three columns:
    left    the exercise (assignment) or the course outline (revision), with the work box
    center  the conversation and the composer (Ask, Check my work, Get a hint, Show me on paper)
    right   the Sheet, closed by default, sliding in when a reply has something to show on paper

  The header always shows the mode (banner), the privacy counter, the hints left for the
  current exercise and where the last reply was computed (On-device / Cloud).
*/
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCheck,
  ClipboardCheck,
  Cloud,
  Cpu,
  Flag,
  GraduationCap,
  Lightbulb,
  ListChecks,
  Lock,
  NotebookPen,
  PencilLine,
  Send,
} from 'lucide-react';
import { TopbarSlot } from '../../app/Layout';
import { Banner, Button, Chip, EmptyState, TypingDots, WorkBox, cx } from '../../ui/components';
import { DevicePanelBody } from '../../ui/DevicePanel';
import { Sheet } from '../../ui/Sheet';
import { useJoinedClass } from './useJoined';
import { useSession } from './useSession';
import { PrivacyChip } from './PrivacyChip';
import { Conversation } from './Conversation';
import { Quiz } from './Quiz';
import { Recap } from './Recap';
import { useDevice } from '../../ai/device';
import { askTutor, warmUpDevice } from '../../ai/tutor';
import type { TutorAction } from '../../ai/prompts/tutor';
import { AiCallError } from '../../ai/call';
import {
  canGetHint,
  hintGateReason,
  initialProgress,
  withCheck,
  withHintShown,
  withWork,
  type HintProgress,
} from '../../domain/effortGate';
import type { AssignmentPackDoc, CoursePack, CoursePackDoc, PackDoc } from '../../domain/schemas';
import type { ChatMessage } from '../../data/db';
import { samplesFor } from '../../demo/samples';

export function Session() {
  const { classId, packId } = useParams();
  const { loading, joined } = useJoinedClass(classId);
  const pack = joined?.packs.find((p) => p.id === packId);
  const device = useDevice();

  if (loading) return <main className="page"><TypingDots label="Opening your session" /></main>;
  if (!joined || !pack)
    return (
      <main className="page page--narrow">
        <EmptyState
          icon={BookOpen}
          title="This material isn't on this computer"
          text="Open your class and pick an assignment or a course."
          action={<Link to={classId ? `/learn/${classId}` : '/join'} className="k-btn k-btn--primary">Back to class</Link>}
        />
      </main>
    );

  const strict = pack.policy.inference === 'strict_on_device';
  if (strict && device.availability !== 'available' && device.availability !== 'checking')
    return <StrictBlocked teacher={joined.cls.teacherName} classId={joined.id} pack={pack} />;

  const courses = joined.packs.filter((p): p is CoursePackDoc => p.kind === 'course').map((p) => p.content);
  return <SessionScreen key={pack.id} classId={joined.id} className={joined.cls.name} teacherName={joined.cls.teacherName} pack={pack} courses={courses} />;
}

function StrictBlocked({ teacher, classId, pack }: { teacher: string; classId: string; pack: PackDoc }) {
  return (
    <main className="page page--narrow">
      <Link to={`/learn/${classId}`} className="backlink"><ArrowLeft size={16} aria-hidden /> Back to class</Link>
      <div className="strict-screen">
        <div className="strict-screen__icon" aria-hidden><Lock size={22} /></div>
        <h1 className="display page__title">Your teacher requires the on-device tutor. This device can't run it.</h1>
        <p className="page__lede">
          {teacher} set “{pack.title}” to <strong>Strict: on this device only</strong>. Nothing you write is sent to the
          cloud, so the tutor needs Gemini Nano running in Chrome on this computer.
        </p>
        <div className="k-card k-card--pad" style={{ marginTop: 24 }}>
          <DevicePanelBody />
        </div>
      </div>
    </main>
  );
}

type Props = { classId: string; className: string; teacherName: string; pack: PackDoc; courses: CoursePack[] };

function SessionScreen({ classId, className, teacherName, pack, courses }: Props) {
  const isA = pack.kind === 'assignment';
  const mode = isA ? 'assignment' : 'revision';
  const device = useDevice();
  // Load Gemini Nano in the background as soon as the session opens: the first call after
  // Chrome starts was over 30 s, which the student would otherwise wait through.
  useEffect(() => {
    if (device.availability === 'available') warmUpDevice();
  }, [device.availability]);
  const s = useSession(classId, pack.id);
  const rec = s.rec;
  const exercises = isA ? (pack as AssignmentPackDoc).content.exercises : [];
  const exId = rec?.currentExerciseId ?? exercises[0]?.id;
  const exercise = exercises.find((e) => e.id === exId);
  const work = (exId && rec?.work[exId]) || '';
  const progress: HintProgress = (exId && rec?.progress[exId]) || initialProgress();
  const maxHints = pack.policy.maxHintsPerExercise;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<TutorAction | null>(null);
  const [sheetMsgId, setSheetMsgId] = useState<string | null>(null);
  const [view, setView] = useState<'chat' | 'quiz' | 'recap'>('chat');
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const messages = useMemo(
    () => (rec?.messages ?? []).filter((m) => !isA || !m.exerciseId || m.exerciseId === exId),
    [rec?.messages, isA, exId],
  );
  const lastTutor = [...(rec?.messages ?? [])].reverse().find((m) => m.role === 'tutor' && m.source);
  const sheetMsg = rec?.messages.find((m) => m.id === sheetMsgId && m.reply?.sheet);

  // Track effort as the student types in the work box.
  function setWork(v: string) {
    if (!exId) return;
    s.update((r) => {
      const p = r.progress[exId] ?? initialProgress();
      return { ...r, work: { ...r.work, [exId]: v }, progress: { ...r.progress, [exId]: withWork(p, v) } };
    });
  }

  function selectExercise(id: string) {
    s.update((r) => ({ ...r, currentExerciseId: id }));
    setSheetMsgId(null);
  }

  async function send(action: TutorAction, text?: string, retryOf?: ChatMessage) {
    if (!rec || busy) return;
    const msgText = (text ?? message).trim();
    if (action === 'ask' && !msgText) return;
    if (action === 'check' && !work.trim()) return;
    if (action === 'hint' && !canGetHint(progress, maxHints)) return;

    let prog = progress;
    if (retryOf) {
      // "Try again" after an error: the student's message is already in the conversation.
      s.update((r) => ({ ...r, messages: r.messages.filter((m) => m.id !== retryOf.id) }));
    } else if (action === 'check' && exId) {
      prog = withCheck(progress, work);
      s.update((r) => ({ ...r, progress: { ...r.progress, [exId]: prog } }));
      s.logEvent('check_work', { exerciseId: exId });
    }
    const label =
      action === 'check' ? 'Check my work' : action === 'hint' ? 'Can I have a hint?' : action === 'paper' ? msgText || 'Show me on paper' : msgText;
    if (!retryOf) s.addMessage({ role: 'student', text: label, action, exerciseId: exId, workSnapshot: action === 'check' ? work : undefined });
    if (!retryOf && (action === 'ask' || action === 'paper')) setMessage('');
    setBusy(action);

    const history = (rec.messages ?? [])
      .filter((m) => !isA || m.exerciseId === exId)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.reply?.message ?? m.text }));

    try {
      const r = await askTutor({
        mode,
        action,
        policy: pack.policy,
        teacherName,
        courses,
        assignment: isA ? (pack as AssignmentPackDoc).content : undefined,
        exercise,
        progress: prog,
        message: action === 'paper' ? msgText || 'Show me a worked example on paper.' : action === 'ask' ? msgText : '',
        work,
        history,
      });
      s.recordCalls(r.calls, device.availability);
      const tm = s.addMessage({
        role: 'tutor',
        text: r.reply.message,
        reply: r.reply,
        source: r.source,
        sourceReason: r.sourceReason,
        notice: r.notice,
        ms: r.ms,
        action,
        exerciseId: exId,
        offerSendToTeacher: r.offerSendToTeacher,
        workSnapshot: action === 'check' ? work : undefined,
        guardBlocked: r.guardBlocked,
      });
      // Anonymous events for the teacher's report.
      if (r.hintLevelShown && exId) {
        s.update((x) => ({ ...x, progress: { ...x.progress, [exId]: withHintShown(x.progress[exId] ?? prog, r.hintLevelShown!, work) } }));
        s.logEvent('hint_used', { exerciseId: exId, level: r.hintLevelShown });
      }
      if (r.reply.misconceptionId) s.logEvent('misconception', { exerciseId: exId, misconceptionId: r.reply.misconceptionId });
      if (r.reply.kind === 'counterexample') s.logEvent('counterexample', { exerciseId: exId });
      if (r.reply.kind === 'refusal') s.logEvent('refusal', { exerciseId: exId });
      if (r.reply.kind === 'out_of_scope') s.logEvent('out_of_scope', { exerciseId: exId });
      if (r.guardBlocked) s.logEvent('guard_blocked', { exerciseId: exId });
      if (r.reply.sheet && (r.reply.sheet.lines.length || r.reply.sheet.annotations?.length)) {
        setSheetMsgId(tm.id);
        if (action === 'paper') s.logEvent('paper_shown', {});
      }
    } catch (e) {
      const err = e instanceof AiCallError ? e : new AiCallError('Something went wrong. Try again.', 'unknown');
      // Busy cloud or a dropped connection: offer to send the same request again.
      const retryable = !['device-unavailable', 'offline', 'app-check'].includes(err.code);
      s.addMessage({
        role: 'tutor',
        text: err.message,
        exerciseId: exId,
        source: undefined,
        action,
        retry: retryable ? { action, text: msgText, waitMs: err.code === 'quota' ? 5000 : 0 } : undefined,
      });
    } finally {
      setBusy(null);
      composerRef.current?.focus();
    }
  }

  const gateReason = isA ? hintGateReason(progress, maxHints) : null;
  const hintsLeft = Math.max(0, Math.min(maxHints, 3) - progress.shownLevel);

  if (!rec) return <main className="page"><TypingDots label="Opening your session" /></main>;

  return (
    <div className="session" data-mode={mode}>
      <TopbarSlot>
        <Banner kind={mode} title={isA ? 'Assignment mode' : 'Revision mode'} sub={isA ? '· Hints only' : '· Explanations and practice'} />
      </TopbarSlot>

      <div className="session__head">
        <Link to={`/learn/${classId}`} className="backlink" aria-label={`Back to ${className}`}>
          <ArrowLeft size={16} aria-hidden /> {className}
        </Link>
        <h1 className="session__title">{pack.title}</h1>
        <div className="session__meta">
          {isA && exercise && <HintDots used={progress.shownLevel} max={Math.min(maxHints, 3)} />}
          {lastTutor?.source && lastTutor.source !== 'fallback' && (
            <Chip
              tone={lastTutor.source === 'on_device' ? 'sage' : 'default'}
              icon={lastTutor.source === 'on_device' ? Cpu : Cloud}
              title={lastTutor.sourceReason ?? 'Where the last reply was computed'}
            >
              <span data-testid="inference-chip">{lastTutor.source === 'on_device' ? 'On-device' : 'Cloud'}</span>
              {lastTutor.sourceReason && <span className="muted" data-testid="inference-reason">· {lastTutor.sourceReason}</span>}
            </Chip>
          )}
          <PrivacyChip items={rec.outgoing} strict={pack.policy.inference === 'strict_on_device'} />
          <Button variant="secondary" size="sm" icon={Flag} onClick={() => setView('recap')} data-testid="finish-session">
            Finish session
          </Button>
        </div>
      </div>

      {view === 'recap' ? (
        <Recap
          rec={rec}
          pack={pack}
          courses={courses}
          onBack={() => setView('chat')}
          onNew={async () => {
            await s.restart();
            setView('chat');
          }}
          onFinished={() => s.logEvent('session_finish', {})}
          update={s.update}
          recordCalls={s.recordCalls}
        />
      ) : (
        <div className={cx('session__grid', sheetMsg && 'has-sheet')}>
          {/* ---------- Left column ---------- */}
          <aside className="session__left" aria-label={isA ? 'Exercise' : 'Course outline'}>
            {isA ? (
              <>
                <nav className="ex-tabs" aria-label="Exercises">
                  {exercises.map((e, i) => {
                    const p = rec.progress[e.id];
                    return (
                      <button
                        key={e.id}
                        type="button"
                        className={cx('ex-tab', e.id === exId && 'is-active')}
                        aria-current={e.id === exId}
                        onClick={() => selectExercise(e.id)}
                        data-testid={`ex-tab-${i + 1}`}
                      >
                        <span className="ex-tab__n">{i + 1}</span>
                        <span className="ex-tab__t">{e.title.replace(/^Exercise \d+\s*·\s*/, '')}</span>
                        {p?.shownLevel ? <span className="ex-tab__h">{p.shownLevel} hint{p.shownLevel > 1 ? 's' : ''}</span> : null}
                      </button>
                    );
                  })}
                </nav>
                {exercise && (
                  <div className="statement">
                    <div className="eyebrow">{exercise.title}</div>
                    <Statement text={exercise.statement} />
                  </div>
                )}
                <div className="work">
                  <div className="work__head">
                    <label className="k-label">Your work</label>
                    <span className="tiny muted">One step per line</span>
                  </div>
                  <WorkBox label="Your work, one step per line" value={work} onChange={setWork} placeholder={'Write your steps here,\none per line.'} minLines={7} />
                  {exercise && samplesFor(pack.id, exercise.id).length > 0 && (
                    <div className="samples">
                      <span className="tiny muted">Try a sample:</span>
                      {samplesFor(pack.id, exercise.id).map((sm) => (
                        <button key={sm.id} type="button" className="sample" title={sm.shows} onClick={() => setWork(sm.work)} data-testid={`sample-${sm.id}`}>
                          {sm.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <CourseOutline pack={pack as CoursePackDoc} onExplain={(t) => void send('paper', `Explain "${t}" and show me a worked example on paper.`)} onQuiz={() => setView('quiz')} busy={!!busy} />
            )}
          </aside>

          {/* ---------- Center column ---------- */}
          <section className="session__center" aria-label="Conversation with the tutor">
            {view === 'quiz' && !isA ? (
              <Quiz classId={classId} pack={pack as CoursePackDoc} onClose={() => setView('chat')} onResult={s.recordQuizResult} />
            ) : (
              <>
                <Conversation
                  messages={messages}
                  busy={busy}
                  isAssignment={isA}
                  maxHints={Math.min(maxHints, 3)}
                  teacherName={teacherName}
                  exerciseTitle={exercise?.title}
                  packs={[pack, ...[]]}
                  courses={courses}
                  onOpenSheet={(m: ChatMessage) => setSheetMsgId(m.id)}
                  onSend={(m: ChatMessage) => {
                    const idx = rec.messages.findIndex((x) => x.id === m.id);
                    const question = [...rec.messages.slice(0, idx)].reverse().find((x) => x.role === 'student');
                    s.sendQuestion(question?.text ?? m.text, m.exerciseId);
                    s.patchMessage(m.id, { sentToTeacher: true });
                  }}
                  openSheetId={sheetMsgId}
                  onRetry={(m: ChatMessage) => m.retry && void send(m.retry.action, m.retry.text, m)}
                />
                <form
                  className="composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send('ask');
                  }}
                >
                  <textarea
                    ref={composerRef}
                    className="composer__input"
                    rows={2}
                    value={message}
                    placeholder={isA ? 'Ask about this exercise. Kalima gives hints, not answers.' : 'Ask anything about the course.'}
                    onChange={(e) => setMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void send('ask');
                      }
                    }}
                    aria-label="Your message to the tutor"
                    data-testid="composer"
                  />
                  <div className="composer__actions">
                    {isA ? (
                      <>
                        <Button variant="secondary" icon={ClipboardCheck} disabled={!work.trim() || !!busy} onClick={() => void send('check')} title={!work.trim() ? 'Write your steps in the work box first.' : 'The tutor checks each line of your work.'} data-testid="check-work">
                          Check my work
                        </Button>
                        <span className="tip-wrap" title={gateReason ?? ''}>
                          <Button variant="secondary" icon={Lightbulb} disabled={!!gateReason || !!busy} onClick={() => void send('hint')} aria-describedby="hint-gate" data-testid="get-hint">
                            Get a hint{hintsLeft ? ` · ${hintsLeft} left` : ''}
                          </Button>
                        </span>
                      </>
                    ) : (
                      <>
                        <Button variant="secondary" icon={NotebookPen} disabled={!!busy} onClick={() => void send('paper')} data-testid="show-paper">
                          Show me on paper
                        </Button>
                        <Button variant="secondary" icon={ListChecks} onClick={() => setView('quiz')} data-testid="open-quiz">
                          Practice quiz
                        </Button>
                      </>
                    )}
                    <Button type="submit" variant="accent" iconRight={Send} disabled={!message.trim() || !!busy} data-testid="ask">
                      Ask
                    </Button>
                  </div>
                  {isA && gateReason && (
                    <p id="hint-gate" className="composer__gate tiny">
                      <Lock size={12} aria-hidden /> {gateReason}
                    </p>
                  )}
                </form>
              </>
            )}
          </section>

          {/* ---------- Right column: the Sheet ---------- */}
          {sheetMsg?.reply?.sheet && (
            <aside className="session__right" aria-label="Sheet">
              <Sheet
                sheet={sheetMsg.reply.sheet}
                studentWork={sheetMsg.reply.sheet.annotations?.length ? sheetMsg.workSnapshot : undefined}
                onClose={() => setSheetMsgId(null)}
                replayKey={sheetMsg.id}
                accent={mode}
              />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function HintDots({ used, max }: { used: number; max: number }) {
  return (
    <span className="hint-dots" title={`${max - used} of ${max} hints left for this exercise`} aria-label={`${max - used} of ${max} hints left`}>
      <Lightbulb size={14} aria-hidden />
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={cx('hint-dot', i < used && 'is-used')} />
      ))}
    </span>
  );
}

/** Exercise statements: code blocks (indented lines) are shown in a monospace box. */
function Statement({ text }: { text: string }) {
  const parts = text.split(/\n\n/);
  return (
    <div className="statement__text">
      {parts.map((p, i) =>
        /\n\s{2,}|^\s*(for|while|i =|count =)/m.test(p) ? (
          <pre key={i} className="statement__code">{p}</pre>
        ) : (
          <p key={i}>{p}</p>
        ),
      )}
    </div>
  );
}

function CourseOutline({ pack, onExplain, onQuiz, busy }: { pack: CoursePackDoc; onExplain: (title: string) => void; onQuiz: () => void; busy: boolean }) {
  const c = pack.content;
  return (
    <div className="outline">
      <div className="eyebrow">Course outline</div>
      <ul className="outline__list">
        {c.notions.map((n) => (
          <li key={n.id}>
            <button type="button" className="outline__item" disabled={busy} onClick={() => onExplain(n.title)} title={`Explain ${n.title} on paper`}>
              <GraduationCap size={15} aria-hidden />
              <span className="grow">{n.title}</span>
              <PencilLine size={14} className="outline__go" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {c.prerequisites.length > 0 && (
        <>
          <div className="eyebrow" style={{ marginTop: 18 }}>Outside this course</div>
          <ul className="outline__pre">
            {c.prerequisites.map((p) => (
              <li key={p.id}>
                <strong>{p.title}</strong> <span className="tiny muted">· {p.fromTopic}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {c.quiz.length > 0 && (
        <button type="button" className="quiz-card" onClick={onQuiz}>
          <CheckCheck size={20} aria-hidden />
          <span className="grow">
            <strong>Practice quiz</strong>
            <span className="tiny muted" style={{ display: 'block' }}>{c.quiz.length} questions · one at a time</span>
          </span>
        </button>
      )}
    </div>
  );
}
