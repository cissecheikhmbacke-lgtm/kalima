/*
  Shell.tsx: the app frame for students and teachers (design section 4, left sidebar).

  A light, collapsible sidebar (268 px) on the left and the page on the right. Each panel
  scrolls on its own, the page itself never does. The sidebar lists:
    - students: "New chat" (a fresh revision chat in the current course), "Search chats",
      the classes they joined as courses, their recent sessions, and who they are;
    - teachers: "New class", their classes as courses, and their name.
  The bottom row also carries the device status (On-device tutor ready / Cloud only),
  which opens the existing device panel: that panel used to live in the top bar.

  Collapsing is remembered on this device. Under 760 px the sidebar becomes a drawer over
  the page (closed by default, Escape or a tap outside closes it).

  Pages that draw their own header (the workspace) put <OpenSidebarButton/> in it; other
  pages get a small floating button when the sidebar is closed.
*/
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { liveQuery } from 'dexie';
import { Cloud, Cpu, Download, PanelLeft, PanelLeftOpen, Plus, Search, WifiOff, X } from 'lucide-react';
import { Logo } from '../ui/Logo';
import { DevicePanelProvider, deviceChipLabel, useOpenDevicePanel } from '../ui/DevicePanel';
import { courseLook, shortCourseName } from '../ui/courseStyle';
import { db, type JoinedClass, type SessionRecord } from '../data/db';
import { listMyClasses } from '../data/remote';
import { useDevice } from '../ai/device';
import type { ClassDoc } from '../domain/schemas';
import { getTeacherName } from '../features/teacher/TeacherHome';
import { cx } from '../ui/components';
import { useRouteFade } from '../ui/reveal';
import { terms } from '../ui/Term';
import { EdgeButton, Splitter, usePanelSize } from '../ui/Splitter';
import { AccountMenu } from './AccountMenu';
import { isDemoClass, seedDemoStudent } from '../demo/seed';

/** One demo seed check per visit, whichever route opens first (A1). */
let seedCheck: Promise<unknown> | null = null;

// ---------- open / closed state ----------

type BarSlots = { title: HTMLElement | null; actions: HTMLElement | null };
type ShellState = { open: boolean; setOpen: (v: boolean) => void; mobile: boolean; bar: BarSlots; sideWidth: number };
const ShellCtx = createContext<ShellState>({ open: true, setOpen: () => {}, mobile: false, bar: { title: null, actions: null }, sideWidth: 268 });
export const useShell = () => useContext(ShellCtx);

/**
 * The page's title and actions in the phone top bar (under 760 px). Renders nothing on wider
 * screens, where the page header already shows them. Pages that draw their own header (the
 * workspace) don't use it.
 */
export function PageBar({ title, children }: { title: string; children?: ReactNode }) {
  const { mobile, bar } = useShell();
  if (!mobile) return null;
  return (
    <>
      {bar.title && createPortal(title, bar.title)}
      {bar.actions && children && createPortal(children, bar.actions)}
    </>
  );
}

const KEY = 'kalima.sidebar';
const SIDE_MIN = 220;
const SIDE_MAX = 360;
/** Dragged narrower than this, the sidebar snaps closed (A4). */
const SIDE_SNAP = 200;
function loadOpen(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'closed';
  } catch {
    return true;
  }
}

function useMobile(): boolean {
  const q = '(max-width: 759px)';
  const [m, setM] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

/** The "open sidebar" button a page header shows while the sidebar is closed. */
export function OpenSidebarButton() {
  const { open, setOpen, mobile } = useShell();
  if (open && !mobile) return null;
  return (
    <button type="button" className="icon-btn icon-btn--outlined" aria-label="Open sidebar" onClick={() => setOpen(true)} data-testid="open-sidebar">
      <PanelLeft size={18} strokeWidth={1.8} aria-hidden />
    </button>
  );
}

export function Shell() {
  const mobile = useMobile();
  const [desktopOpen, setDesktopOpen] = useState(loadOpen);
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  const teacher = loc.pathname.startsWith('/teach');
  const workspace = /^\/learn\/[^/]+\/[^/]+/.test(loc.pathname);
  const open = mobile ? drawer : desktopOpen;
  // The main content of each route fades in (220 ms, 6 px rise); the phone top bar stays put.
  const pageRef = useRouteFade<HTMLDivElement>(loc.pathname);
  const [barTitle, setBarTitle] = useState<HTMLElement | null>(null);
  const [barActions, setBarActions] = useState<HTMLElement | null>(null);
  // The sidebar's width (N2): 220 to 360 px, dragged from its edge, saved on this device.
  const [sideW, setSideW, resetSideW] = usePanelSize('kalima.size.sidebar', 268);
  const sideWidth = Math.max(SIDE_MIN, Math.min(SIDE_MAX, sideW));

  const setOpen = useCallback(
    (v: boolean) => {
      if (mobile) return setDrawer(v);
      setDesktopOpen(v);
      try {
        localStorage.setItem(KEY, v ? 'open' : 'closed');
      } catch {
        /* storage blocked: the choice lasts for this visit */
      }
    },
    [mobile],
  );

  // The drawer closes on navigation and with Escape.
  useEffect(() => setDrawer(false), [loc.pathname, loc.search]);
  // Shortcuts anywhere in the app (N3): "?" lists them, N starts a new chat (students).
  const navTo = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable))) return;
      if (document.querySelector('.k-modal')) return;
      if (e.key === '?') {
        e.preventDefault();
        window.dispatchEvent(new Event('kalima:shortcuts'));
      } else if (e.key.toLowerCase() === 'n' && !teacher) {
        const btn = document.querySelector<HTMLButtonElement>('[data-testid="new-chat"]:not(:disabled)');
        if (btn) {
          e.preventDefault();
          btn.click();
        } else if (/^\/learn\//.test(loc.pathname)) navTo(loc.pathname.split('/').slice(0, 3).join('/'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [teacher, loc.pathname, navTo]);
  useEffect(() => {
    if (!mobile || !drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobile, drawer]);

  const ctx = useMemo(
    () => ({ open, setOpen, mobile, bar: { title: barTitle, actions: barActions }, sideWidth: open && !mobile ? sideWidth : 0 }),
    [open, setOpen, mobile, barTitle, barActions, sideWidth],
  );

  return (
    <DevicePanelProvider>
      <ShellCtx.Provider value={ctx}>
        <div className={cx('shell', open ? 'shell--open' : 'shell--closed', mobile && 'shell--mobile')}>
          {open && (
            <aside className="side" aria-label="Sidebar" style={mobile ? undefined : { width: sideWidth, flexBasis: sideWidth }}>
              {teacher ? <TeacherSide onClose={() => setOpen(false)} /> : <StudentSide onClose={() => setOpen(false)} />}
            </aside>
          )}
          {!mobile && open && (
            <Splitter
              label="Resize the sidebar"
              value={sideWidth}
              min={SIDE_MIN}
              max={SIDE_MAX}
              dir={1}
              onChange={setSideW}
              onReset={resetSideW}
              collapseSelf={{ below: SIDE_SNAP, run: () => setOpen(false) }}
              testId="split-sidebar"
            />
          )}
          {/* A4: dragged under 200 px, the sidebar closes and leaves a slim edge to bring it back. */}
          {!mobile && !open && <EdgeButton side="left" label="Show sidebar" icon={<PanelLeftOpen size={13} aria-hidden />} onOpen={() => setOpen(true)} testId="edge-sidebar" />}
          {mobile && open && <div className="side-scrim" onClick={() => setOpen(false)} aria-hidden />}
          <div className="shell__main">
            {/* Phones: a real top bar (menu, the page title, its actions). The workspace draws its own. */}
            {mobile && !workspace && (
              <header className="mbar" data-testid="mobile-bar">
                <OpenSidebarButton />
                <span className="mbar__title" ref={setBarTitle} />
                <span className="mbar__actions" ref={setBarActions} />
              </header>
            )}
            {!mobile && !workspace && !open && (
              <div className="shell__float">
                <OpenSidebarButton />
              </div>
            )}
            <div className="shell__page" ref={pageRef}>
              <Outlet />
            </div>
          </div>
        </div>
      </ShellCtx.Provider>
    </DevicePanelProvider>
  );
}

// ---------- shared pieces ----------

function SideHead({ onClose }: { onClose: () => void }) {
  const { mobile } = useShell();
  return (
    <div className="side__head">
      <Link to="/" className="side__brand" aria-label="Kalima home">
        <Logo />
      </Link>
      <button type="button" className="icon-btn" aria-label="Close sidebar" onClick={onClose}>
        {mobile ? <X size={18} aria-hidden /> : <PanelLeft size={18} strokeWidth={1.8} aria-hidden />}
      </button>
    </div>
  );
}

function CourseTile({ name, size = 30 }: { name: string; size?: number }) {
  const look = courseLook(name);
  return (
    <span className="course-tile" style={{ background: look.hex, width: size, height: size, flexBasis: size }} aria-hidden>
      {look.glyph}
    </span>
  );
}
export { CourseTile };

function CourseRow({ to, name, teacher, selected, testId }: { to: string; name: string; teacher: string; selected: boolean; testId?: string }) {
  return (
    <Link to={to} className={cx('side-course', selected && 'is-selected')} aria-current={selected ? 'page' : undefined} data-testid={testId}>
      <CourseTile name={name} />
      <span className="side-course__text">
        <span className="side-course__name">{shortCourseName(name)}</span>
        <span className="side-course__teacher">{teacher}</span>
      </span>
    </Link>
  );
}

/**
 * Bottom row: the account menu (N3: who is using Kalima, settings, theme, shortcuts, help,
 * about, leave), and the device status that opens the device panel.
 */
function WhoAmI({ name, role, demo = false }: { name: string; role: 'Student' | 'Teacher'; demo?: boolean }) {
  const s = useDevice();
  const openPanel = useOpenDevicePanel();
  const label = deviceChipLabel(s);
  const Icon = s.availability === 'available' ? Cpu : !s.online ? WifiOff : s.availability === 'downloading' ? Download : Cloud;
  return (
    <div className="side__foot">
      <button type="button" className="side-device" onClick={openPanel} aria-label={`${label}. Open device panel`} data-testid="device-status">
        <Icon size={14} aria-hidden />
        <span data-testid="device-chip">{terms(label)}</span>
      </button>
      <AccountMenu name={name} role={role} demo={demo} />
    </div>
  );
}

// ---------- student ----------

export function useLive<T>(query: () => Promise<T>, deps: unknown[], initial: T): T {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setV, error: () => {} });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}

/** Title of a chat in Recents: the student's first question, else the material's title. */
export function chatTitle(s: SessionRecord, classes: JoinedClass[]): string {
  const pack = classes.find((c) => c.id === s.classId)?.packs.find((p) => p.id === s.packId);
  const first = s.messages.find((m) => m.role === 'student' && m.action === 'ask');
  const base = pack?.title.replace(/:/g, ' ·') ?? 'Chat';
  if (pack?.kind === 'course' && first) return first.text.length > 48 ? first.text.slice(0, 46) + '…' : first.text;
  return base;
}

function StudentSide({ onClose }: { onClose: () => void }) {
  const m = useMatch('/learn/:classId/*');
  const classId = m?.params.classId;
  const loc = useLocation();
  const nav = useNavigate();
  const currentSession = new URLSearchParams(loc.search).get('s');
  const classes = useLive(() => db.classes.orderBy('joinedAt').toArray(), [], [] as JoinedClass[]);
  const sessions = useLive(() => db.sessions.orderBy('updatedAt').reverse().limit(30).toArray(), [], [] as SessionRecord[]);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const packId = loc.pathname.split('/')[3];
  const hasDemo = classes.some(isDemoClass);
  // A browser that opened the demo before a new seed version gets the missing courses and
  // chats here too, even when it comes back straight to a chat and never passes by /demo.
  useEffect(() => {
    if (hasDemo) seedCheck ??= seedDemoStudent().catch((e) => console.warn('[kalima] demo seed', e));
  }, [hasDemo]);

  const current = classes.find((c) => c.id === classId) ?? classes[classes.length - 1];
  const course = current?.packs.find((p) => p.kind === 'course');
  // The open chat is the one in the URL, else the latest one of the open material.
  const openId = currentSession ?? sessions.find((s) => s.packId === packId && s.classId === classId)?.id;
  const recents = sessions
    .filter((s) => s.messages.some((m) => m.role === 'student') || Object.values(s.board ?? {}).some((b) => b.length) || (s.pages ?? []).some((pg) => pg.entries.length || pg.strokes.length) || s.id === openId)
    .map((s) => ({ s, title: chatTitle(s, classes), cls: classes.find((c) => c.id === s.classId) }))
    .filter((r) => r.cls && (!q.trim() || r.title.toLowerCase().includes(q.trim().toLowerCase())))
    .slice(0, 12);

  return (
    <>
      <SideHead onClose={onClose} />
      <button
        type="button"
        className="side-new"
        disabled={!current || !course}
        title={!current ? 'Join a class first' : !course ? 'This class has no course to revise yet' : 'Start a revision chat in this course'}
        onClick={() => current && course && nav(`/learn/${current.id}/${course.id}?new=${Date.now()}`)}
        data-testid="new-chat"
      >
        <Plus size={16} strokeWidth={2.2} aria-hidden /> New chat
      </button>
      {searching ? (
        <div className="side-search is-on">
          <Search size={15} aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
            onKeyDown={(e) => e.key === 'Escape' && (setQ(''), setSearching(false))}
          />
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Stop searching" onClick={() => (setQ(''), setSearching(false))}>
            <X size={14} aria-hidden />
          </button>
        </div>
      ) : (
        <button type="button" className="side-search" onClick={() => setSearching(true)}>
          <Search size={15} aria-hidden /> Search chats
        </button>
      )}

      <nav className="side__group" aria-label="Courses">
        <div className="side__label">
          Courses
          <Link to="/join" className="icon-btn icon-btn--sm" aria-label="Join a class" title="Join a class">
            <Plus size={15} aria-hidden />
          </Link>
        </div>
        {classes.length === 0 && <p className="side__empty">No class yet. Join one with your teacher's code.</p>}
        {classes.map((c) => (
          <CourseRow key={c.id} to={`/learn/${c.id}`} name={c.cls.name} teacher={c.cls.teacherName} selected={c.id === classId} testId={`side-class-${c.id}`} />
        ))}
      </nav>

      {recents.length > 0 && (
        <nav className="side__group side__group--scroll" aria-label="Recent chats">
          <div className="side__label">Recents</div>
          {recents.map(({ s, title, cls }) => (
            <Link
              key={s.id}
              to={`/learn/${s.classId}/${s.packId}?s=${s.id}`}
              className={cx('side-recent', s.id === openId && 'is-selected')}
              aria-current={s.id === openId ? 'page' : undefined}
            >
              <span className="side-recent__dot" style={{ background: courseLook(cls!.cls.name).hex }} aria-hidden />
              <span className="side-recent__title">{title}</span>
            </Link>
          ))}
        </nav>
      )}
      {searching && q && recents.length === 0 && <p className="side__empty">No chat matches “{q}”.</p>}

      <WhoAmI name="Student" role="Student" demo={classes.some((c) => isDemoClass(c) || /demo/i.test(c.cls.name))} />
    </>
  );
}

// ---------- teacher ----------

let classesCache: Promise<ClassDoc[]> | null = null;
/** The teacher's classes, loaded once per visit (pages that create a class call refreshTeacherClasses). */
export function refreshTeacherClasses() {
  classesCache = null;
  window.dispatchEvent(new Event('kalima:teacher-classes'));
}

function TeacherSide({ onClose }: { onClose: () => void }) {
  const m = useMatch('/teach/:classId/*');
  const classId = m?.params.classId;
  const [classes, setClasses] = useState<ClassDoc[]>([]);
  const nav = useNavigate();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener('kalima:teacher-classes', on);
    return () => window.removeEventListener('kalima:teacher-classes', on);
  }, []);
  useEffect(() => {
    let alive = true;
    classesCache ??= listMyClasses().catch(() => []);
    void classesCache.then((c) => alive && setClasses(c));
    return () => {
      alive = false;
    };
  }, [tick, classId]);
  const name = getTeacherName() || 'Teacher';

  return (
    <>
      <SideHead onClose={onClose} />
      <button type="button" className="side-new" onClick={() => nav(classId ? `/teach/${classId}/new` : '/teach?new=1')} data-testid="side-new-pack">
        <Plus size={16} strokeWidth={2.2} aria-hidden /> {classId ? 'New pack' : 'New class'}
      </button>
      <Link to="/teach" className={cx('side-search', !classId && 'is-current')}>
        <PanelLeft size={15} aria-hidden /> All classes
      </Link>
      <nav className="side__group side__group--scroll" aria-label="Your classes">
        <div className="side__label">
          Courses
          <Link to="/teach?new=1" className="icon-btn icon-btn--sm" aria-label="New class" title="New class">
            <Plus size={15} aria-hidden />
          </Link>
        </div>
        {classes.length === 0 && <p className="side__empty">Your classes show up here.</p>}
        {classes.map((c) => (
          <CourseRow key={c.id} to={`/teach/${c.id}`} name={c.name} teacher={c.name.endsWith('(demo)') ? 'Demo class' : `Code ${c.code}`} selected={c.id === classId} />
        ))}
      </nav>
      <WhoAmI name={name} role="Teacher" />
    </>
  );
}

