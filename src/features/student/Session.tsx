/*
  Session.tsx: the student workspace (design section 4, screens/workspace-*.png), the main
  screen of Kalima. Full height, no page scroll: the sidebar (Shell.tsx), the thread and
  the board each scroll on their own.

    header    "Course › Teacher", the title, the privacy counter, Finish session, the
              Assignment | Revision switch (the class's assignment and course) and Board.
    thread    the mode line ("Assignment · hints only"), the exercise or the course outline,
              then the conversation (Conversation.tsx). Max 720 px, centred.
    composer  "+" (a photo of your work), Check my work and Hint (assignment) or Show me on
              paper and Quiz (revision), the mic, the round send button. Voice is off in
              Assignment (the teacher's rule); in Revision it fills the text box.
    board     Board.tsx, opened automatically when the tutor writes. The student's own steps
              live there now (typed or handwritten): they are the work "Check my work" reads.

  Hybrid inference, the teacher's policies, the privacy counter, offline use, the quiz and
  the recap work exactly as before; only where things sit has changed.
*/
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CheckCheck,
  FileText,
  Flag,
  GraduationCap,
  Lightbulb,
  ListChecks,
  Lock,
  Mic,
  MicOff,
  NotebookPen,
  PanelLeftOpen,
  PanelRightOpen,
  MessageSquare,
  PencilLine,
  Plus,
  SquareCheckBig,
  type LucideIcon,
} from 'lucide-react';
import { EmptyState, TypingDots, cx } from '../../ui/components';
import { DevicePanelBody } from '../../ui/DevicePanel';
import { Board, tutorSteps, type AskResult } from '../../ui/board/Board';
import { inkToPng, strokesToPng } from '../../ui/board/ink';
import { circledContent, noteLines } from '../../ui/board/askSheet';
import { notationFromModel } from '../../ai/notation';
import { effortText, pageHasWork, studentLines, workText } from '../../ui/board/notebook';
import { OpenSidebarButton, useShell } from '../../app/Shell';
import { EdgeButton, Splitter, usePanelSize } from '../../ui/Splitter';
import { PANEL_MIN, PANEL_NAME, closePanel, onScreen, openPanel, togglePanel, touchPanel, type PanelId } from './workspace/panels';
import { buildCourseDoc, findSource, hasCourseDoc } from './workspace/courseDoc';
import { DocPanel, type DocTarget } from './workspace/DocPanel';
import { NotebookTabs, type TabInfo } from '../../ui/board/Tabs';
import { FEATURES } from '../../ui/features';
import { pagesOfSession, printPages } from '../print/printNotebook';
import { shortCourseName } from '../../ui/courseStyle';
import { useJoinedClass } from './useJoined';
import { useSession } from './useSession';
import { useSpeech } from './workspace/useSpeech';
import { PrivacyChip } from './PrivacyChip';
import { Conversation } from './Conversation';
import { Quiz } from './Quiz';
import { Recap } from './Recap';
import { useDevice } from '../../ai/device';
import { askTutor, warmUpDevice } from '../../ai/tutor';
import { fileToBase64, transcribeImage } from '../../ai/transcribe';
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
import { randomId } from '../../data/remote';
import type { BoardEntry, BoardPage, ChatMessage, JoinedClass } from '../../data/db';
import { samplesFor } from '../../demo/samples';
import { packBoardFor } from './workspace/packBoard';

export function Session() {
  const { classId, packId } = useParams();
  const { loading, joined } = useJoinedClass(classId);
  const pack = joined?.packs.find((p) => p.id === packId);
  const device = useDevice();
  const [params] = useSearchParams();

  if (loading)
    return (
      <main className="page">
        <TypingDots label="Opening your session" />
      </main>
    );
  if (!joined || !pack)
    return (
      <main className="page page--narrow">
        <EmptyState
          icon={BookOpen}
          title="This material isn't on this computer"
          text="Open your class and pick an assignment or a course."
          action={
            <Link to={classId ? `/learn/${classId}` : '/join'} className="k-btn k-btn--primary">
              Back to class
            </Link>
          }
        />
      </main>
    );

  const strict = pack.policy.inference === 'strict_on_device';
  if (strict && device.availability !== 'available' && device.availability !== 'checking')
    return <StrictBlocked teacher={joined.cls.teacherName} classId={joined.id} pack={pack} />;

  const courses = joined.packs
    .filter((p): p is CoursePackDoc => p.kind === 'course')
    .map((p) => p.content);
  return (
    <Workspace
      key={`${pack.id}:${params.get('s') ?? ''}:${params.get('new') ?? ''}`}
      joined={joined}
      pack={pack}
      courses={courses}
      sessionId={params.get('s')}
      fresh={params.get('new')}
    />
  );
}

function StrictBlocked({
  teacher,
  classId,
  pack,
}: {
  teacher: string;
  classId: string;
  pack: PackDoc;
}) {
  return (
    <main className="page page--narrow">
      <Link to={`/learn/${classId}`} className="backlink">
        <ArrowLeft size={16} aria-hidden /> Back to class
      </Link>
      <div className="strict-screen">
        <div className="strict-screen__icon" aria-hidden>
          <Lock size={22} />
        </div>
        <h1 className="display page__title">
          Your teacher requires the on-device tutor. This device can&apos;t run it.
        </h1>
        <p className="page__lede">
          {teacher} set “{pack.title}” to <strong>Strict: on this device only</strong>. Nothing you
          write is sent to the cloud, so the tutor has to run in Chrome on this computer.
        </p>
        <div className="k-card k-card--pad" style={{ marginTop: 24 }}>
          <DevicePanelBody />
        </div>
      </div>
    </main>
  );
}

type Props = {
  joined: JoinedClass;
  pack: PackDoc;
  courses: CoursePack[];
  sessionId: string | null;
  fresh: string | null;
};

const WIDE = '(min-width: 1100px)';
const isWide = () => typeof matchMedia !== 'function' || matchMedia(WIDE).matches;

/** The text of the board's lines, one per line: what "Check my work" reads. */
export function workOf(page: Pick<BoardPage, 'entries' | 'strokes' | 'typed'>): string {
  return workText(studentLines(page));
}
function entriesFromWork(work: string): BoardEntry[] {
  return work
    .split('\n')
    .filter((l, i, all) => l.trim() || i < all.length - 1)
    .map((text, i) => ({ id: `w${i}`, text }));
}
/** The notebook page of an exercise (or of the course in revision), from older sessions too. */
export function pageFor(
  pages: BoardPage[] | undefined,
  key: string,
  name: string,
  legacy: { board?: BoardEntry[]; work?: string },
  exerciseId?: string,
): BoardPage {
  const found = pages?.find((p) => p.id === key);
  if (found) return found;
  return {
    id: key,
    name,
    exerciseId,
    entries: legacy.board ?? entriesFromWork(legacy.work ?? ''),
    strokes: [],
  };
}

function Workspace({ joined, pack, courses, sessionId, fresh }: Props) {
  const classId = joined.id;
  const teacherName = joined.cls.teacherName;
  const isA = pack.kind === 'assignment';
  const mode = isA ? 'assignment' : 'revision';
  const device = useDevice();
  const nav = useNavigate();
  // Load the on-device model in the background as soon as the workspace opens: the first
  // call after Chrome starts was over 30 s, which the student would otherwise wait through.
  useEffect(() => {
    if (device.availability === 'available') warmUpDevice();
  }, [device.availability]);
  const s = useSession(classId, pack.id, sessionId, fresh);
  const rec = s.rec;
  const exercises = useMemo(
    () => (isA ? (pack as AssignmentPackDoc).content.exercises : []),
    [isA, pack],
  );
  const exId = rec?.currentExerciseId ?? exercises[0]?.id;
  const exercise = exercises.find((e) => e.id === exId);
  const key = isA ? (exId ?? 'none') : 'course';
  // The notebook (N5): one page per exercise (or "Notes" in revision), then the pages the
  // student added. `page` is the exercise's page (what Check my work reads); `viewPage` is the
  // tab open on the board.
  const allPages = useMemo(() => {
    const defaults: BoardPage[] = isA
      ? exercises.map((e, i) =>
          pageFor(
            rec?.pages,
            e.id,
            `Exercise ${i + 1}`,
            { board: rec?.board?.[e.id], work: rec?.work[e.id] },
            e.id,
          ),
        )
      : [
          pageFor(rec?.pages, 'course', 'Notes', {
            board: rec?.board?.course,
            work: rec?.work.course,
          }),
        ];
    const extras = (rec?.pages ?? []).filter((p) => !defaults.some((d) => d.id === p.id));
    const list = [...defaults, ...extras.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))];
    const order = rec?.pageOrder;
    if (!order) return list;
    const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
    return [...list].sort((a, b) => rank(a.id) - rank(b.id));
  }, [rec?.pages, rec?.board, rec?.work, rec?.pageOrder, isA, exercises]);
  const page = allPages.find((p) => p.id === key) ?? pageFor(undefined, key, 'Exercise', {}, exId);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const viewPage = (FEATURES.tabs && allPages.find((p) => p.id === activePageId)) || page;
  const viewId = viewPage.id;
  const work = workOf(page);
  const progress: HintProgress = (exId && rec?.progress[exId]) || initialProgress();
  const maxHints = pack.policy.maxHintsPerExercise;
  const cloudAllowed = pack.policy.inference === 'prefer_on_device' && device.online;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<TutorAction | 'photo' | null>(null);
  const [sheetMsgId, setSheetMsgId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  // Open panels on a wide screen (A4, A6), least recently used first. See workspace/panels.ts.
  const [panels, setPanels] = useState<PanelId[]>(() => (isWide() ? ['chat', 'board'] : ['chat']));
  const boardOpen = panels.includes('board');
  const docOpen = panels.includes('doc');
  // Two panels on a wide screen, one at a time over the chat on phones and tablets.
  const showPanel = useCallback(
    (id: PanelId) => setPanels((p) => (isWide() ? openPanel(p, id) : id === 'chat' ? ['chat'] : openPanel(p, id, 1))),
    [],
  );
  const setBoardOpen = useCallback(
    (v: boolean | ((o: boolean) => boolean)) =>
      setPanels((p) => {
        const want = typeof v === 'function' ? v(p.includes('board')) : v;
        return want ? openPanel(p, 'board', isWide() ? 2 : 1) : closePanel(p, 'board');
      }),
    [],
  );
  const [view, setView] = useState<'chat' | 'quiz' | 'recap'>('chat');
  const [docTarget, setDocTarget] = useState<DocTarget | null>(null);
  const [needTyped, setNeedTyped] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  // The textarea grows with its text up to 6 lines, then scrolls (A3).
  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const line = parseFloat(getComputedStyle(el).lineHeight) || 22;
    el.style.height = `${Math.min(el.scrollHeight, Math.round(line * 6))}px`;
  }, [message]);
  // The board's width on wide screens (N2): 360 px to 70 % of the window, the chat keeps 380 px.
  const { sideWidth } = useShell();
  const [boardW, setBoardW, resetBoardW] = usePanelSize('kalima.size.board', 460);
  const [winW, setWinW] = useState(() =>
    typeof window === 'undefined' ? 1440 : window.innerWidth,
  );
  useEffect(() => {
    const on = () => setWinW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const wide = winW > 1100;
  // Phones and tablets keep the chat underneath: the board slides over it.
  const chatOpen = !wide || panels.includes('chat');
  const touchAt = (t: EventTarget) => {
    const el = t as HTMLElement;
    const id: PanelId | null = el.closest?.('.board')
      ? 'board'
      : el.closest?.('.docp')
        ? 'doc'
        : el.closest?.('.ws__main')
          ? 'chat'
          : null;
    if (id) setPanels((p) => touchPanel(p, id));
  };
  // Two panels side by side: the left one fills, the right one has its width (A6).
  const shown = wide ? onScreen(panels) : [];
  const pair = shown.length === 2 ? { left: shown[0], right: shown[1] } : null;
  const avail = winW - sideWidth;
  const leftMin = pair ? PANEL_MIN[pair.left] : PANEL_MIN.chat;
  const boardMax = Math.max(360, Math.min(winW * 0.7, avail - leftMin));
  const boardWidth = Math.max(360, Math.min(boardMax, boardW));
  const [docW, setDocW, resetDocW] = usePanelSize('kalima.size.doc', 440);
  const docMax = Math.max(360, Math.min(winW * 0.6, avail - PANEL_MIN.chat));
  const docWidth = Math.max(360, Math.min(docMax, docW));
  // Under 1100 px the board or the document covers the thread: Escape closes it (unless a menu inside is open).
  useEffect(() => {
    if (!boardOpen && !docOpen) return;
    const esc = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !isWide() &&
        !document.querySelector('.pace__menu, .toolpop, .ntabs__menu, .ntab__edit, .k-modal')
      )
        setPanels(['chat']);
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [boardOpen, docOpen]);
  const fileRef = useRef<HTMLInputElement>(null);

  const messages = useMemo(
    () => (rec?.messages ?? []).filter((m) => !isA || !m.exerciseId || m.exerciseId === exId),
    [rec?.messages, isA, exId],
  );

  // The board shows every reply that wrote on this page; Next line acts on the chosen one,
  // else the latest.
  const boardMsgs = messages.filter(
    (m) => m.role === 'tutor' && tutorSteps(m.reply?.sheet) > 0 && (m.pageId ?? key) === viewId,
  );
  const tutorMsg = boardMsgs.find((m) => m.id === sheetMsgId) ?? boardMsgs[boardMsgs.length - 1];
  const revealedOf = useCallback(
    (m: ChatMessage) => Math.min(rec?.revealed?.[m.id] ?? 1, tutorSteps(m.reply?.sheet)),
    [rec?.revealed],
  );
  // Marks of the latest check, while the student's lines are still the ones it read.
  const checkMsg = [...messages]
    .reverse()
    .find((m) => m.role === 'tutor' && m.reply?.sheet?.annotations?.length);
  const marks =
    checkMsg && checkMsg.workSnapshot === work
      ? { msgId: checkMsg.id, annotations: checkMsg.reply!.sheet!.annotations! }
      : null;

  // The teacher's own worked board (a drawing and its lines) opens the exercise when the pack
  // has one, so the demo never depends on a model drawing. It is written once per exercise.
  const seed = rec ? packBoardFor(pack, exercise, mode) : null;
  const seeded = Boolean(
    rec?.messages.some((m) => m.source === 'pack' && (isA ? m.exerciseId === exId : true)),
  );
  useEffect(() => {
    if (!seed || seeded || !rec) return;
    const m = s.addMessage({
      role: 'tutor',
      text: seed.message,
      reply: seed.reply,
      source: 'pack',
      exerciseId: isA ? exId : undefined,
      action: 'paper',
      pageId: key,
    });
    setFreshId(m.id);
    setBoardOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(seed), seeded, Boolean(rec), exId]);

  // Every change to the page is saved with the session (IndexedDB, through Dexie).
  const setPage = useCallback(
    (next: BoardPage) => {
      const lines = studentLines(next);
      s.update((r) => {
        const pages = r.pages ?? [];
        const i = pages.findIndex((x) => x.id === next.id);
        const out = {
          ...r,
          pages:
            i >= 0
              ? pages.map((x, j) => (j === i ? next : x))
              : [...pages, { createdAt: Date.now(), ...next }],
          work: { ...r.work, [next.id]: workText(lines) },
        };
        // A handwritten line not read yet still counts as a real try for the hint gate.
        const ex = next.exerciseId;
        if (isA && ex)
          out.progress = {
            ...r.progress,
            [ex]: withWork(r.progress[ex] ?? initialProgress(), effortText(lines)),
          };
        return out;
      });
    },
    [s, isA],
  );
  const setEntries = useCallback(
    (entries: BoardEntry[]) => setPage({ ...page, entries }),
    [setPage, page],
  );

  function selectExercise(id: string) {
    s.update((r) => ({ ...r, currentExerciseId: id }));
    setSheetMsgId(null);
    setNeedTyped([]);
    setActivePageId(null);
  }

  // ---------- tabs (N5) ----------
  const tabs: TabInfo[] = allPages.map((p) => ({
    id: p.id,
    name: p.name,
    kind: p.kind ?? (p.exerciseId || p.id === 'course' ? 'exercise' : 'page'),
  }));
  /** Saves the whole notebook, in tab order (the default pages are written down the first time). */
  const savePages = (pages: BoardPage[]) =>
    s.update((r) => ({
      ...r,
      pages: pages.map((p) => ({ createdAt: Date.now(), ...p })),
      pageOrder: pages.map((p) => p.id),
    }));
  function selectTab(id: string) {
    const pg = allPages.find((p) => p.id === id);
    if (!pg) return;
    if (isA && pg.exerciseId && pg.exerciseId !== exId) selectExercise(pg.exerciseId);
    setActivePageId(id);
    setSheetMsgId(null);
  }
  function addPage(kind: 'page' | 'draft') {
    const draft = allPages.find((p) => p.kind === 'draft');
    if (kind === 'draft' && draft) return setActivePageId(draft.id);
    const n = allPages.filter((p) => p.kind === 'page').length + 1;
    const pg: BoardPage = {
      id: randomId('pg-'),
      name: kind === 'draft' ? 'Draft' : `Page ${n}`,
      kind,
      entries: [],
      strokes: [],
      createdAt: Date.now(),
    };
    savePages([...allPages, pg]);
    setActivePageId(pg.id);
  }

  function reveal(m: ChatMessage, n: number) {
    s.update((r) => ({ ...r, revealed: { ...(r.revealed ?? {}), [m.id]: n } }));
  }

  /**
   * Handwritten lines are read before a check: each handwritten band of the page is
   * rasterised and read in the cloud when allowed, else typed by the student under it.
   */
  async function readHandwriting(pg: BoardPage): Promise<BoardPage | null> {
    const missing = studentLines(pg).filter((l) => l.unread);
    if (!missing.length) return pg;
    if (!cloudAllowed) {
      setNeedTyped(missing.map((e) => e.id));
      setNote(
        pack.policy.inference === 'strict_on_device'
          ? 'Your teacher keeps everything on this computer. Type what you wrote under each handwritten line so Kalima can check it.'
          : "You're offline. Type what you wrote under each handwritten line so Kalima can check it.",
      );
      return null;
    }
    let out: BoardPage = { ...pg, typed: { ...(pg.typed ?? {}) } };
    for (const l of missing) {
      const png =
        l.kind === 'entry'
          ? await inkToPng(l.entry.ink!)
          : await strokesToPng(pg.strokes.filter((k) => l.band.strokeIds.includes(k.id)));
      const t = await transcribeImage(png, 'image/png', 'cloud');
      s.update((r) => ({
        ...r,
        outgoing: t.bytesSent
          ? [
              ...r.outgoing,
              {
                ts: Date.now(),
                type: 'ai_cloud',
                bytes: t.bytesSent,
                reason: 'Cloud: reading a handwritten line (photo of work)',
              },
            ]
          : r.outgoing,
      }));
      const text = t.lines.join(' ');
      out =
        l.kind === 'entry'
          ? {
              ...out,
              entries: out.entries.map((e) =>
                e.id === l.id && e.ink ? { ...e, ink: { ...e.ink, typed: text } } : e,
              ),
            }
          : { ...out, typed: { ...out.typed, [l.id]: text } };
    }
    setPage(out);
    return out;
  }

  async function send(action: TutorAction, text?: string, retryOf?: ChatMessage) {
    if (!rec || busy) return;
    const msgText = (text ?? message).trim();
    if (action === 'ask' && !msgText) return;
    if (action === 'check' && !pageHasWork(page)) return;
    if (action === 'hint' && !canGetHint(progress, maxHints)) return;

    let checkWork = work;
    if (action === 'check' && !retryOf) {
      setBusy('check');
      let read: BoardPage | null;
      try {
        read = await readHandwriting(page);
      } catch (e) {
        setBusy(null);
        setNote(
          (e as Error).message ||
            'Kalima could not read your handwriting. Type what you wrote under the line.',
        );
        setNeedTyped(
          studentLines(page)
            .filter((l) => l.unread)
            .map((l) => l.id),
        );
        return;
      }
      setBusy(null);
      if (!read) return;
      checkWork = workOf(read);
    }
    setNote(null);
    setNeedTyped([]);

    let prog = progress;
    if (retryOf) {
      // "Try again" after an error: the student's message is already in the conversation.
      s.update((r) => ({ ...r, messages: r.messages.filter((m) => m.id !== retryOf.id) }));
    } else if (action === 'check' && exId) {
      prog = withCheck(progress, checkWork);
      s.update((r) => ({ ...r, progress: { ...r.progress, [exId]: prog } }));
      s.logEvent('check_work', { exerciseId: exId });
    }
    const label =
      action === 'check'
        ? 'Check my work'
        : action === 'hint'
          ? 'Can I have a hint?'
          : action === 'paper'
            ? msgText || 'Show me on paper'
            : msgText;
    if (!retryOf)
      s.addMessage({
        role: 'student',
        text: label,
        action,
        exerciseId: exId,
        workSnapshot: action === 'check' ? checkWork : undefined,
      });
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
        message:
          action === 'paper'
            ? msgText || 'Show me a worked example on paper.'
            : action === 'ask'
              ? msgText
              : '',
        work: checkWork,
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
        workSnapshot: action === 'check' ? checkWork : undefined,
        guardBlocked: r.guardBlocked,
        // The tutor writes on the exercise's page in an assignment, on the open page in revision.
        pageId: isA ? key : viewId,
      });
      // Anonymous events for the teacher's report.
      if (r.hintLevelShown && exId) {
        s.update((x) => ({
          ...x,
          progress: {
            ...x.progress,
            [exId]: withHintShown(x.progress[exId] ?? prog, r.hintLevelShown!, checkWork),
          },
        }));
        s.logEvent('hint_used', { exerciseId: exId, level: r.hintLevelShown });
      }
      if (r.reply.misconceptionId)
        s.logEvent('misconception', { exerciseId: exId, misconceptionId: r.reply.misconceptionId });
      if (r.reply.kind === 'counterexample') s.logEvent('counterexample', { exerciseId: exId });
      if (r.reply.kind === 'refusal') s.logEvent('refusal', { exerciseId: exId });
      if (r.reply.kind === 'out_of_scope') s.logEvent('out_of_scope', { exerciseId: exId });
      if (r.guardBlocked) s.logEvent('guard_blocked', { exerciseId: exId });
      // Something to write or mark on the board: it opens and starts writing.
      if (r.reply.sheet && (tutorSteps(r.reply.sheet) || r.reply.sheet.annotations?.length)) {
        if (tutorSteps(r.reply.sheet)) {
          setSheetMsgId(tm.id);
          setFreshId(tm.id);
        }
        if (isA) setActivePageId(null); // back to the exercise's page, where the tutor writes
        setBoardOpen(true);
        if (action === 'paper') s.logEvent('paper_shown', {});
      }
    } catch (e) {
      const err =
        e instanceof AiCallError
          ? e
          : new AiCallError('Something went wrong. Try again.', 'unknown');
      // Busy cloud or a dropped connection: offer to send the same request again.
      const retryable = !['device-unavailable', 'offline', 'app-check'].includes(err.code);
      s.addMessage({
        role: 'tutor',
        text: err.message,
        exerciseId: exId,
        source: undefined,
        action,
        retry: retryable
          ? { action, text: msgText, waitMs: err.code === 'quota' ? 5000 : 0 }
          : undefined,
      });
    } finally {
      setBusy(null);
      composerRef.current?.focus();
    }
  }

  /**
   * "Ask Kalima" on the sheet (A7). Reads what the student circled (text already known, else
   * the strokes: in the cloud when the class allows it, on device with Gemini Nano when it
   * reads images, else the student types it), asks the tutor with the same rules as the chat
   * (Assignment: a hint, Revision: a short explanation, leak rules always), and returns 1 to
   * 3 lines that the board writes next to the selection.
   */
  async function askOnSheet(ids: string[], question: string, typed?: string): Promise<AskResult> {
    if (!rec || busy) return { ok: false, error: 'Kalima is busy. Try again in a moment.' };
    const c = circledContent(viewPage, ids);
    const parts = [...c.known];
    if (typed) parts.push(typed);
    else if (c.unread.length) {
      setBusy('ask');
      let read = '';
      try {
        const png = await strokesToPng(c.unread);
        if (cloudAllowed) {
          const t = await transcribeImage(png, 'image/png', 'cloud');
          if (t.bytesSent)
            s.update((r) => ({ ...r, outgoing: [...r.outgoing, { ts: Date.now(), type: 'ai_cloud', bytes: t.bytesSent, reason: 'Cloud: reading what you circled on the board' }] }));
          read = t.lines.join(' ');
        } else if (device.availability === 'available') {
          // Gemini Nano with image input, when this Chrome supports it; else the student types it.
          read = (await transcribeImage(png, 'image/png', 'device')).lines.join(' ');
        }
      } catch {
        read = '';
      } finally {
        setBusy(null);
      }
      if (!read.trim()) return { ok: false, needText: true, error: cloudAllowed ? 'Kalima could not read it. Type what you circled.' : undefined };
      parts.push(read);
    }
    const circled = parts.join(' / ').slice(0, 300);
    s.addMessage({ role: 'student', text: question, action: 'ask', exerciseId: exId, onBoard: true });
    setBusy('ask');
    try {
      const history = (rec.messages ?? [])
        .filter((m) => !isA || m.exerciseId === exId)
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.reply?.message ?? m.text }));
      const r = await askTutor({
        mode,
        action: 'ask',
        policy: pack.policy,
        teacherName,
        courses,
        assignment: isA ? (pack as AssignmentPackDoc).content : undefined,
        exercise,
        progress,
        message: `I circled this on my board: "${circled}". ${question || 'Is this right? What should I look at?'} Answer in one or two short sentences.`,
        work,
        history,
      });
      s.recordCalls(r.calls, device.availability);
      const lines = noteLines(r.reply.message, r.reply.sheet?.lines.map((l) => l.text));
      // The reply is written next to the selection, not at the free rule: no sheet on the message.
      const tm = s.addMessage({
        role: 'tutor',
        text: lines.join(' '),
        reply: { ...r.reply, sheet: undefined },
        source: r.source,
        sourceReason: r.sourceReason,
        ms: r.ms,
        action: 'ask',
        exerciseId: exId,
        guardBlocked: r.guardBlocked,
        pageId: viewId,
        onBoard: true,
      });
      if (r.hintLevelShown && exId) {
        s.update((x) => ({ ...x, progress: { ...x.progress, [exId]: withHintShown(x.progress[exId] ?? progress, r.hintLevelShown!, work) } }));
        s.logEvent('hint_used', { exerciseId: exId, level: r.hintLevelShown });
      }
      if (r.guardBlocked) s.logEvent('guard_blocked', { exerciseId: exId });
      return { ok: true, msgId: tm.id, lines };
    } catch (e) {
      return { ok: false, error: e instanceof AiCallError ? e.message : 'Something went wrong. Try again.' };
    } finally {
      setBusy(null);
    }
  }

  /** "+" in the composer: a photo of the student's work becomes typed lines on the board. */
  async function addPhoto(file: File | undefined) {
    if (!file || !rec) return;
    if (!['image/jpeg', 'image/png'].includes(file.type))
      return setNote('Use a JPEG or PNG photo.');
    setBusy('photo');
    try {
      const data = await fileToBase64(file);
      const t = await transcribeImage(data, file.type as 'image/png' | 'image/jpeg', 'cloud');
      if (t.bytesSent)
        s.update((r) => ({
          ...r,
          outgoing: [
            ...r.outgoing,
            {
              ts: Date.now(),
              type: 'ai_cloud',
              bytes: t.bytesSent,
              reason: 'Cloud: reading a photo of your work',
            },
          ],
        }));
      if (!t.lines.length)
        setNote(
          'Kalima could not read any line in this photo. Try a sharper one, or type your steps.',
        );
      else {
        setEntries([
          ...page.entries,
          ...t.lines.map((text, i) => ({ id: randomId('e-'), text, ts: Date.now() + i })),
        ]);
        setBoardOpen(true);
        setNote(null);
      }
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const speech = useSpeech((t) => setMessage((m) => (m.trim() ? `${m.trimEnd()} ${t}` : t)));
  const gateReason = isA ? hintGateReason(progress, maxHints) : null;
  const hintsLeft = Math.max(0, Math.min(maxHints, 3) - progress.shownLevel);
  const coursePack = joined.packs.find((p) => p.kind === 'course');
  const assignPack = joined.packs.find((p) => p.kind === 'assignment');
  const title = pack.title.replace(/\s*:\s*/, ' · ');
  const boardEmpty = !pageHasWork(page);
  const geometry = /triangle|pythag|angle|hypotenuse/i.test(
    `${exercise?.statement ?? ''} ${pack.title}`,
  );
  const stepHint = geometry ? 'Type a step, e.g. c^2 = 3^2 + 4^2' : 'Type a step, e.g. 3x = 20 - 5';

  if (!rec)
    return (
      <main className="page">
        <TypingDots label="Opening your session" />
      </main>
    );

  // The composer's two actions: Check my work and Hint (assignment), or Show me on paper and Quiz (revision).
  const actions: ComposerAction[] = isA
    ? [
        {
          id: 'check-work',
          label: 'Check my work',
          short: 'Check',
          icon: SquareCheckBig,
          disabled: boardEmpty || !!busy,
          run: () => void send('check'),
          title: boardEmpty
            ? 'Write your steps on the board first.'
            : 'Kalima checks each line of your work.',
        },
        {
          id: 'get-hint',
          label: 'Hint',
          icon: Lightbulb,
          disabled: !!gateReason || !!busy,
          run: () => void send('hint'),
          title:
            gateReason ?? `${hintsLeft} hint${hintsLeft === 1 ? '' : 's'} left for this exercise`,
          describedBy: gateReason ? 'hint-gate' : undefined,
        },
      ]
    : [
        {
          id: 'show-paper',
          label: 'Show me on paper',
          short: 'On paper',
          icon: NotebookPen,
          disabled: !!busy,
          run: () => void send('paper'),
        },
        {
          id: 'open-quiz',
          label: 'Quiz',
          icon: ListChecks,
          disabled: false,
          run: () => setView('quiz'),
        },
      ];

  // The course material as a document (A6), and where to open it.
  // Built on each render: a few dozen small blocks, and no hook may follow the early returns above.
  const courseDoc = buildCourseDoc(joined.packs, isA ? exercise : undefined, shortCourseName(joined.cls.name));
  const hasDoc = hasCourseDoc(joined.packs) || Boolean(courseDoc.pdf);
  const openDoc = (source?: string) => {
    // A source the document does not hold (an exercise's method) opens at the statement.
    const at = source ? (findSource(courseDoc, source) ?? (isA && exercise ? findSource(courseDoc, `statement:${exercise.id}`) : null)) : null;
    setDocTarget(at ? { ...at, nonce: Date.now() } : null);
    showPanel('doc');
  };

  const top =
    view === 'chat' ? (
      isA ? (
        exercise && (
        <StatementCard
          text={exercise.statement}
          samples={samplesFor(pack.id, exercise.id)}
          onOpenDoc={hasDoc ? () => openDoc(`statement:${exercise.id}`) : undefined}
          onSample={(w) =>
            setEntries(
              entriesFromWork(w).map((e, i) => ({ ...e, id: randomId('e-'), ts: Date.now() + i })),
            )
          }
        />
        )
      ) : (
        <OutlineCard
          pack={pack as CoursePackDoc}
          busy={!!busy}
          onExplain={(t) =>
            void send('paper', `Explain "${t}" and show me a worked example on paper.`)
          }
          onQuiz={() => setView('quiz')}
        />
      )
    ) : null;

  return (
    <div
      className={cx(
        'ws',
        boardOpen && 'ws--board',
        !chatOpen && 'ws--nochat',
        wide && shown.length === 1 && `ws--${shown[0]}-fill`,
        pair?.left === 'doc' && 'ws--doc-fill',
      )}
      data-mode={mode}
    >
      <header className="ws-head">
        <OpenSidebarButton />
        <div className="ws-head__titles">
          <div className="ws-head__crumb">
            {shortCourseName(joined.cls.name)} › {teacherName}
          </div>
          <h1 className="ws-head__title">{title}</h1>
        </div>
        <PrivacyChip items={rec.outgoing} strict={pack.policy.inference === 'strict_on_device'} />
        <button
          type="button"
          className="icon-btn icon-btn--outlined"
          onClick={() => setView('recap')}
          data-tip="Finish session"
          aria-label="Finish session"
          data-testid="finish-session"
        >
          <Flag size={16} aria-hidden />
        </button>
        <div className="seg" role="group" aria-label="Mode">
          <button
            type="button"
            className={cx('seg__btn', isA && 'is-on')}
            aria-pressed={isA}
            disabled={!assignPack}
            onClick={() => !isA && assignPack && nav(`/learn/${classId}/${assignPack.id}`)}
            title={assignPack ? 'Assignment: hints only' : 'No assignment in this class yet'}
            translate="no"
          >
            Assignment
          </button>
          <button
            type="button"
            className={cx('seg__btn', !isA && 'is-on')}
            aria-pressed={!isA}
            disabled={!coursePack}
            onClick={() => isA && coursePack && nav(`/learn/${classId}/${coursePack.id}`)}
            title={coursePack ? 'Revision: full explanations' : 'No course in this class yet'}
            data-testid="mode-revision"
            translate="no"
          >
            Revision
          </button>
        </div>
        {/* The view switch (A6): Chat, Board, Document; two can be on (one on phones). */}
        <div className="views" role="group" aria-label="Panels">
          {(
            [
              { id: 'chat', label: 'Chat', icon: MessageSquare, on: wide ? chatOpen : !boardOpen && !docOpen },
              { id: 'board', label: 'Board', icon: PencilLine, on: boardOpen },
              ...(hasDoc ? [{ id: 'doc', label: 'Document', icon: FileText, on: docOpen }] : []),
            ] as { id: PanelId; label: string; icon: LucideIcon; on: boolean }[]
          ).map((v) => (
            <button
              key={v.id}
              type="button"
              className={cx('views__btn', v.on && 'is-on')}
              aria-pressed={v.on}
              aria-label={v.label}
              data-tip={v.on && wide ? `Hide the ${PANEL_NAME[v.id]}` : `Show the ${PANEL_NAME[v.id]}`}
              onClick={() =>
                wide
                  ? setPanels((p) => togglePanel(p, v.id))
                  : v.on && v.id !== 'chat'
                    ? setPanels(['chat'])
                    : showPanel(v.id)
              }
              data-testid={v.id === 'board' ? 'open-board' : `view-${v.id}`}
            >
              <v.icon size={16} strokeWidth={1.9} aria-hidden />
              <span className="views__label">{v.label}</span>
            </button>
          ))}
        </div>
      </header>
      <div
        className="ws__body"
        // The panel the student clicks or types in becomes the last one to be closed (A6).
        onPointerDownCapture={(e) => touchAt(e.target)}
        onFocusCapture={(e) => touchAt(e.target)}
      >
        {chatOpen ? (
          <main className="ws__main">
        {isA && view === 'chat' && exercises.length > 1 && (
          <ExerciseTabs exercises={exercises} exId={exId} onSelect={selectExercise} progress={rec.progress} />
        )}
            {view === 'recap' ? (
              <div className="ws-thread">
                <div className="thread">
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
                </div>
              </div>
            ) : view === 'quiz' && !isA ? (
              <div className="ws-thread">
                <div className="thread">
                  <Quiz
                    classId={classId}
                    pack={pack as CoursePackDoc}
                    onClose={() => setView('chat')}
                    onResult={s.recordQuizResult}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="ws-thread">
                  <div className="thread">
                    <Conversation
                      messages={messages}
                      busy={busy === 'photo' ? null : busy}
                      isAssignment={isA}
                      maxHints={Math.min(maxHints, 3)}
                      teacherName={teacherName}
                      exerciseTitle={exercise?.title}
                      packs={[pack]}
                      courses={courses}
                      top={top}
                      stepOf={(m) =>
                        tutorSteps(m.reply?.sheet)
                          ? { shown: revealedOf(m), total: tutorSteps(m.reply?.sheet) }
                          : null
                      }
                      onOpenSheet={(m: ChatMessage) => {
                        setSheetMsgId(m.id);
                        setActivePageId(m.pageId ?? null);
                        setBoardOpen(true);
                      }}
                      onSend={(m: ChatMessage) => {
                        const idx = rec.messages.findIndex((x) => x.id === m.id);
                        const question = [...rec.messages.slice(0, idx)]
                          .reverse()
                          .find((x) => x.role === 'student');
                        s.sendQuestion(question?.text ?? m.text, m.exerciseId);
                        s.patchMessage(m.id, { sentToTeacher: true });
                      }}
                      openSheetId={boardOpen ? (tutorMsg?.id ?? null) : null}
                      onOpenSource={hasDoc ? openDoc : undefined}
                      onRetry={(m: ChatMessage) =>
                        m.retry && void send(m.retry.action, m.retry.text, m)
                      }
                    />
                  </div>
                </div>

                <div className="ws-compose">
                  <form
                    className="composer"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send('ask');
                    }}
                  >
                    <label htmlFor="ask" className="sr-only">
                      Message to the tutor
                    </label>
                    <textarea
                      id="ask"
                      ref={composerRef}
                      className="composer__input"
                      rows={2}
                      value={message}
                      placeholder={
                        isA
                          ? `Ask about ${exercise ? exercise.title.split('·')[0].trim().toLowerCase() : 'this exercise'}…`
                          : 'Ask anything about the course…'
                      }
                      onChange={(e) => setMessage(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void send('ask');
                        }
                      }}
                      data-testid="composer"
                    />
                    <div className="composer__row">
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/jpeg,image/png"
                        capture="environment"
                        hidden
                        onChange={(e) => void addPhoto(e.target.files?.[0])}
                        data-testid="photo-work"
                      />
                      <button
                        type="button"
                        className="cbtn cbtn--icon"
                        aria-label="Add a photo of your work"
                        title={
                          cloudAllowed
                            ? 'Add a photo of your work: Kalima writes its lines on the board'
                            : pack.policy.inference === 'strict_on_device'
                              ? 'Photos are read in the cloud, and your teacher keeps everything on this computer'
                              : 'Photos are read in the cloud: you are offline'
                        }
                        disabled={!cloudAllowed || !!busy}
                        onClick={() => fileRef.current?.click()}
                      >
                        <Plus size={17} aria-hidden />
                      </button>
                      {/* The composer adapts to its own width (A3, container queries in session.css): full
                      labels from 560 px, icon + short label from 420 px, icons only below. */}
                      {actions.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          className="cbtn cbtn--act"
                          disabled={a.disabled}
                          onClick={a.run}
                          title={a.title ?? a.label}
                          aria-label={a.label}
                          aria-describedby={a.describedBy}
                          data-testid={a.id}
                        >
                          <a.icon size={15} className="cbtn__icon" aria-hidden />
                          <span className="cbtn__full" aria-hidden>
                            {a.label}
                          </span>
                          <span className="cbtn__short" aria-hidden>
                            {a.short ?? a.label}
                          </span>
                        </button>
                      ))}
                      <span className="grow" />
                      {isA ? (
                        <button
                          type="button"
                          className="cbtn cbtn--icon cbtn--mic-off"
                          disabled
                          aria-label="Voice is off during assignments"
                          title="Voice is off during assignments"
                        >
                          <MicOff size={17} aria-hidden />
                        </button>
                      ) : (
                        speech.supported && (
                          <button
                            type="button"
                            className={cx(
                              'cbtn cbtn--icon cbtn--mic',
                              speech.listening && 'is-live',
                            )}
                            aria-label={speech.listening ? 'Stop listening' : 'Speak your question'}
                            aria-pressed={speech.listening}
                            title={
                              speech.listening ? 'Listening… click to stop' : 'Speak your question'
                            }
                            onClick={() => (speech.listening ? speech.stop() : speech.start())}
                            data-testid="mic"
                          >
                            <Mic size={17} aria-hidden />
                          </button>
                        )
                      )}
                      <button
                        type="submit"
                        className="send-btn"
                        aria-label="Send"
                        disabled={!message.trim() || !!busy}
                        data-testid="ask"
                      >
                        <ArrowUp size={17} strokeWidth={2.2} aria-hidden />
                      </button>
                    </div>
                  </form>
                  {/* Only what changes with the state (A2): the mode line already says hints only. */}
                  {(() => {
                    const t =
                      busy === 'photo'
                        ? 'Reading your photo…'
                        : (note ??
                          (isA && speech.supported ? 'Voice is off during assignments.' : null));
                    return t ? <p className="composer__note">{t}</p> : null;
                  })()}
                  {isA && gateReason && (
                    <p id="hint-gate" className="composer__gate">
                      <Lock size={12} aria-hidden /> {gateReason}
                    </p>
                  )}
                </div>
              </>
            )}
          </main>
        ) : (
          <EdgeButton
            side="left"
            label="Show chat"
            icon={<PanelLeftOpen size={13} aria-hidden />}
            onOpen={() => setPanels((p) => openPanel(p, 'chat'))}
            testId="edge-chat"
          />
        )}

        {docOpen && (
          <>
            {!wide && <div className="ws-scrim" onClick={() => setPanels(['chat'])} aria-hidden />}
            {pair?.right === 'doc' && (
              <Splitter
                label="Resize the document"
                value={docWidth}
                min={PANEL_MIN.doc}
                max={docMax}
                dir={-1}
                onChange={setDocW}
                onReset={resetDocW}
                collapseSelf={{ below: PANEL_MIN.doc, run: () => setPanels((p) => closePanel(p, 'doc')) }}
                collapseOther={{ above: avail - PANEL_MIN.chat, run: () => setPanels((p) => closePanel(p, 'chat')) }}
                testId="split-doc"
              />
            )}
            <DocPanel
              doc={courseDoc}
              target={docTarget}
              width={pair?.right === 'doc' ? docWidth : undefined}
              onClose={() => setPanels((p) => closePanel(p, 'doc'))}
            />
          </>
        )}

        {boardOpen && (
          <>
            {!wide && <div className="ws-scrim" onClick={() => setBoardOpen(false)} aria-hidden />}
            {pair?.right === 'board' && (
              <Splitter
                label="Resize the board"
                value={boardWidth}
                min={PANEL_MIN.board}
                max={boardMax}
                dir={-1}
                onChange={setBoardW}
                onReset={resetBoardW}
                // A4: far right, the board would get under 360 px and closes; far left, the chat would
                // get under 380 px and closes. Enter closes the board.
                collapseSelf={{ below: PANEL_MIN.board, run: () => setBoardOpen(false) }}
                collapseOther={{
                  above: avail - leftMin,
                  run: () => setPanels((p) => closePanel(p, pair.left)),
                }}
                testId="split-board"
              />
            )}
            <Board
              width={pair?.right === 'board' ? boardWidth : undefined}
              key={viewId}
              mode={mode}
              title={
                viewPage.kind
                  ? viewPage.name
                  : isA
                    ? (exercise?.title ?? title)
                    : tutorMsg?.reply?.sheet?.title || title
              }
              page={viewPage}
              onPage={setPage}
              tutors={boardMsgs.map((m) => ({
                msgId: m.id,
                ts: m.ts,
                sheet: m.reply!.sheet!,
                revealed: revealedOf(m),
              }))}
              currentId={tutorMsg?.id ?? null}
              onReveal={(id, n) => {
                const m = boardMsgs.find((x) => x.id === id);
                if (m) reveal(m, n);
              }}
              marks={viewId === key ? marks : null}
              tabs={
                FEATURES.tabs ? (
                  <NotebookTabs
                    tabs={tabs}
                    active={viewId}
                    onSelect={selectTab}
                    onAdd={addPage}
                    onRename={(id, name) =>
                      savePages(allPages.map((p) => (p.id === id ? { ...p, name } : p)))
                    }
                    onDelete={(id) => {
                      savePages(allPages.filter((p) => p.id !== id));
                      if (id === viewId) setActivePageId(null);
                    }}
                    onReorder={(ids) =>
                      savePages(ids.map((id) => allPages.find((p) => p.id === id)!).filter(Boolean))
                    }
                    onDownload={
                      FEATURES.print
                        ? (id) => {
                            const pg = allPages.find((p) => p.id === id);
                            if (!pg || !rec) return;
                            const out = pagesOfSession({ ...rec, pages: [pg] }, joined);
                            void printPages(
                              out.length
                                ? out
                                : [
                                    {
                                      course: joined.cls.name,
                                      teacher: teacherName,
                                      title: pg.name,
                                      date: Date.now(),
                                      page: pg,
                                      tutors: [],
                                      marks: [],
                                    },
                                  ],
                            );
                          }
                        : undefined
                    }
                  />
                ) : undefined
              }
              fresh={Boolean(tutorMsg && tutorMsg.id === freshId)}
              below={(id) =>
                needTyped.includes(id) ? (
                  <TypedAsk
                    onDone={(t) => {
                      setPage(
                        id.startsWith('band:')
                          ? { ...page, typed: { ...(page.typed ?? {}), [id]: t } }
                          : {
                              ...page,
                              entries: page.entries.map((e) =>
                                e.id === id && e.ink ? { ...e, ink: { ...e.ink, typed: t } } : e,
                              ),
                            },
                      );
                      setNeedTyped((n) => n.filter((x) => x !== id));
                    }}
                  />
                ) : null
              }
              onClose={() => setBoardOpen(false)}
              stepHint={stepHint}
              onAsk={FEATURES.askOnSheet ? askOnSheet : undefined}
              dictation={
                FEATURES.dictation
                  ? {
                      allowed: !isA || Boolean(pack.policy.dictationInAssignments),
                      toNotation: async (phrase) => {
                        // Notation only, never solving: on device first, in the cloud when the class allows it.
                        try {
                          if (device.availability === 'available') return (await notationFromModel(phrase, 'device')).text || null;
                          if (!cloudAllowed) return null;
                          const r = await notationFromModel(phrase, 'cloud');
                          if (r.bytesSent)
                            s.update((x) => ({ ...x, outgoing: [...x.outgoing, { ts: Date.now(), type: 'ai_cloud', bytes: r.bytesSent, reason: 'Cloud: writing dictated math as notation' }] }));
                          return r.text || null;
                        } catch {
                          return null;
                        }
                      },
                    }
                  : undefined
              }
            />
          </>
        )}
        {wide && !boardOpen && !docOpen && (
          <EdgeButton
            side="right"
            label="Show board"
            icon={<PanelRightOpen size={13} aria-hidden />}
            onOpen={() => setBoardOpen(true)}
            testId="edge-board"
          />
        )}
      </div>
    </div>
  );
}

type ComposerAction = {
  id: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  disabled: boolean;
  run: () => void;
  title?: string;
  describedBy?: string;
};

/** "Type what you wrote so Kalima can check it": under a handwritten line, in Strict or offline. */
function TypedAsk({ onDone }: { onDone: (text: string) => void }) {
  const [v, setV] = useState('');
  return (
    <form
      className="typed-ask"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onDone(v.trim());
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder="Type what you wrote so Kalima can check it"
        aria-label="Type what you wrote on this line"
        autoFocus
        data-testid="typed-ask"
      />
      <button type="submit" className="btn-sm btn-sm--outlined" disabled={!v.trim()}>
        Done
      </button>
    </form>
  );
}

/**
 * The exercises as a row of tabs at the top of the chat column, under the header (A5):
 * "1 Two steps", "2 Brackets...". Arrow keys move between them, Home and End jump.
 */
function ExerciseTabs({
  exercises,
  exId,
  onSelect,
  progress,
}: {
  exercises: AssignmentPackDoc['content']['exercises'];
  exId?: string;
  onSelect: (id: string) => void;
  progress: Record<string, HintProgress>;
}) {
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = exercises.findIndex((x) => x.id === exId);
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? exercises.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = exercises[(to + exercises.length) % exercises.length];
    const list = e.currentTarget;
    onSelect(next.id);
    requestAnimationFrame(() => list.querySelector<HTMLButtonElement>(`[data-ex="${next.id}"]`)?.focus());
  };
  return (
    <div className="ex-tabs" role="tablist" aria-label="Exercises" onKeyDown={key} data-testid="ex-tabs">
      {exercises.map((e, i) => {
        const p = progress[e.id];
        const on = e.id === exId;
        return (
          <button
            key={e.id}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            className={cx('ex-tab', on && 'is-on')}
            onClick={() => onSelect(e.id)}
            data-ex={e.id}
            data-testid={`ex-tab-${i + 1}`}
            title={e.title}
          >
            <span className="ex-tab__n">{i + 1}</span>
            <span className="ex-tab__t">{e.title.replace(/^Exercise \d+\s*·\s*/, '')}</span>
            {p?.shownLevel ? (
              <span className="ex-tab__h" aria-label={`${p.shownLevel} hint${p.shownLevel > 1 ? 's' : ''} used`}>
                {p.shownLevel}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The statement of the exercise in its own card (A5): 3 lines, then "Show more" when it is
 * longer; "Open as document" when the class has course material to read next to it.
 */
function StatementCard({
  text,
  samples,
  onSample,
  onOpenDoc,
}: {
  text: string;
  samples: { id: string; label: string; shows: string; work: string }[];
  onSample: (work: string) => void;
  onOpenDoc?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    setMore(false);
    const el = ref.current;
    if (el) setLong(el.scrollHeight > el.clientHeight + 2);
  }, [text]);
  return (
    <div className="ex-card" data-testid="statement">
      <div ref={ref} className={cx('statement', !more && 'is-clamped', long && !more && 'is-cut')} id="statement-text">
        <Statement text={text} />
      </div>
      {(long || onOpenDoc) && (
        <div className="statement__actions">
          {long && (
            <button type="button" className="link-btn" aria-expanded={more} aria-controls="statement-text" onClick={() => setMore((m) => !m)} data-testid="statement-more">
              {more ? 'Show less' : 'Show more'}
            </button>
          )}
          {onOpenDoc && (
            <button type="button" className="link-btn" onClick={onOpenDoc} data-testid="statement-doc">
              <FileText size={13} aria-hidden /> Open as document
            </button>
          )}
        </div>
      )}
      {samples.length > 0 && (
        <div className="samples">
          <span className="samples__label">Try a sample:</span>
          {samples.map((sm) => (
            <button key={sm.id} type="button" className="sample" title={sm.shows} onClick={() => onSample(sm.work)} data-testid={`sample-${sm.id}`}>
              {sm.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Exercise statements: code blocks (indented lines) are shown in a monospace box. */
function Statement({ text }: { text: string }) {
  const parts = text.split(/\n\n/);
  return (
    <div className="statement__text">
      {parts.map((p, i) =>
        /\n\s{2,}|^\s*(for|while|i =|count =)/m.test(p) ? (
          <pre key={i} className="statement__code" translate="no">
            {p}
          </pre>
        ) : (
          <p key={i}>{p}</p>
        ),
      )}
    </div>
  );
}

function OutlineCard({
  pack,
  onExplain,
  onQuiz,
  busy,
}: {
  pack: CoursePackDoc;
  onExplain: (title: string) => void;
  onQuiz: () => void;
  busy: boolean;
}) {
  const c = pack.content;
  return (
    <div className="ex-card">
      <div className="ex-card__label">Pick a notion to see it on the board</div>
      <div className="outline-chips">
        {c.notions.map((n) => (
          <button
            key={n.id}
            type="button"
            className="ex-pill"
            disabled={busy}
            onClick={() => onExplain(n.title)}
            title={`Explain ${n.title} on the board`}
          >
            <GraduationCap size={14} aria-hidden />
            <span className="ex-pill__t">{n.title}</span>
          </button>
        ))}
        {c.quiz.length > 0 && (
          <button type="button" className="ex-pill ex-pill--quiz" onClick={onQuiz}>
            <CheckCheck size={14} aria-hidden />
            <span className="ex-pill__t">Practice quiz · {c.quiz.length} questions</span>
          </button>
        )}
      </div>
      {c.prerequisites.length > 0 && (
        <p className="ex-card__pre">
          Outside this course: {c.prerequisites.map((p) => p.title).join(', ')}.
        </p>
      )}
    </div>
  );
}
