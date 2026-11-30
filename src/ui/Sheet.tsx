/*
  Sheet.tsx: the signature element (spec section 8). A sheet of paper where the tutor
  writes beside the student, line by line, like a teacher with a pen.

  Two uses:
    - "write":    the tutor writes lines (a worked example in revision, a short reminder
                  or counterexample in an assignment). Each line is revealed character by
                  character at the pace of sheetTiming.ts (about 9 per second, small pauses
                  after "=", "→" and each term, 500 ms between lines), a pen riding the edge.
    - "feedback": the student's own lines appear at once (they wrote them), then the tutor's
                  marks are drawn on top, 600 ms each: a hand-drawn circle, a strike-through,
                  a check mark, or a gap marker "a step is missing here" between two lines.

  The student picks the paper (lined, 5 mm grid, plain) and the writing speed (Calm, Normal,
  Quick) in the sheet's header; both are remembered on this device (sheetPrefs.ts).
  A click on the paper (or Enter while it has focus) finishes the writing at once.

  How the reveal works: each line is one real text node. Its character edges are measured
  with a Range, and a Web Animation moves a clip-path edge (and the pen) from one edge to the
  next at the scheduled times. The marks are CSS animations with scheduled delays, held until
  the line animations start so both stay in step. Every animation under the paper is
  finished by a click, and re-timed when the speed changes mid-sheet.

  Accessibility: every line is real text (screen readers read it even while animating),
  "Plain text" shows the same content in the UI font with no animation, and
  prefers-reduced-motion turns all animation off (here and in sheet.css).
*/
import {
  Fragment,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { Gauge, Grid3x3, PenLine, Rows3, Square, Type, X, type LucideIcon } from 'lucide-react';
import type { Sheet as SheetData } from '../domain/schemas';
import { plainMath } from '../domain/mathFormat';
import {
  SPEEDS,
  setSheetPrefs,
  useReducedMotion,
  useSheetPrefs,
  type Paper,
  type Speed,
} from './sheetPrefs';
import { PACE, scheduleSheet, type LineTiming } from './sheetTiming';
import './sheet.css';

export type SheetProps = {
  sheet: SheetData;
  /** For step feedback: the student's own work the annotations refer to. */
  studentWork?: string;
  onClose?: () => void;
  /** Changes when a new reply arrives, to replay the animation. */
  replayKey?: string;
  accent?: 'assignment' | 'revision';
};

type Line = { text: string; kind: 'write' | 'note' | 'student' };
type Annotation = NonNullable<SheetData['annotations']>[number];
type LineMarks = { marks: Annotation[]; gap?: Annotation };

const PAPER_OPTIONS: { id: Paper; label: string; title: string; Icon: LucideIcon }[] = [
  { id: 'lined', label: 'Lined', title: 'Lined paper', Icon: Rows3 },
  { id: 'grid', label: 'Grid', title: 'Grid paper (5 mm squares)', Icon: Grid3x3 },
  { id: 'plain', label: 'Plain', title: 'Plain paper (blank page)', Icon: Square },
];
const SPEED_LABELS: Record<Speed, string> = { calm: 'Calm', normal: 'Normal', quick: 'Quick' };

const sec = (ms: number) => `${(ms / 1000).toFixed(3)}s`;

export function Sheet({ sheet, studentWork, onClose, replayKey, accent = 'revision' }: SheetProps) {
  const [plain, setPlain] = useState(false);
  const { paper, speed } = useSheetPrefs();
  const reduced = useReducedMotion();
  const cps = SPEEDS[speed];
  const feedback = Boolean(studentWork && sheet.annotations?.length);

  // One run per reply. It keeps the speed it was scheduled at; a later speed change
  // re-times the running animations instead of restarting them.
  const [run, setRun] = useState(() => ({ key: replayKey, cps }));
  if (run.key !== replayKey) setRun({ key: replayKey, cps });
  const [doneRun, setDoneRun] = useState<object | null>(null);
  const animate = !plain && !reduced && doneRun !== run;

  const lines = useMemo<Line[]>(
    () =>
      feedback
        ? (studentWork ?? '').split('\n').map((text) => ({ text: text || ' ', kind: 'student' }))
        : sheet.lines.map((l) => ({ text: plainMath(l.text) || ' ', kind: l.kind })),
    [sheet, studentWork, feedback],
  );

  const marksByLine = useMemo(() => {
    const m = new Map<number, LineMarks>();
    for (const a of sheet.annotations ?? []) {
      const e = m.get(a.studentLine) ?? { marks: [] };
      if (a.mark === 'gap') e.gap ??= a;
      else e.marks.push(a);
      m.set(a.studentLine, e);
    }
    return m;
  }, [sheet]);

  const timing = useMemo(
    () =>
      scheduleSheet(
        lines.map((l, i) => {
          const e = marksByLine.get(i + 1);
          return {
            text: l.text,
            student: l.kind === 'student',
            marks: (e?.marks.length ?? 0) + (e?.gap ? 1 : 0),
          };
        }),
        run.cps,
      ),
    [lines, marksByLine, run.cps],
  );

  const paperRef = useRef<HTMLDivElement>(null);
  const rate = cps / run.cps;
  const rateRef = useRef(rate);
  useLayoutEffect(() => {
    rateRef.current = rate;
    allAnimations(paperRef.current).forEach((a) => a.updatePlaybackRate(rate));
  }, [rate]);

  useLayoutEffect(() => {
    const el = paperRef.current;
    if (!el || !animate) return;
    if (typeof el.animate !== 'function' || typeof el.getAnimations !== 'function') {
      setDoneRun(run); // no Web Animations (old browser, tests): show the finished sheet
      return;
    }
    let cancelled = false;
    const made: Animation[] = [];
    const start = () => {
      if (cancelled) return;
      try {
        el.querySelectorAll<HTMLElement>('.sheet__ink[data-line]').forEach((ink) => {
          const lt = timing.lines[Number(ink.dataset.line)];
          if (lt?.ends.length) made.push(...writeLine(ink, lt));
        });
      } catch {
        made.forEach((a) => a.finish());
        el.dataset.fallback = '1'; // sheet.css shows every line as is
      }
      el.dataset.live = '1';
      const all = el.getAnimations({ subtree: true });
      all.forEach((a) => a.updatePlaybackRate(rateRef.current));
      Promise.all(all.map((a) => a.finished)).then(
        () => !cancelled && setDoneRun(run),
        () => {},
      );
    };
    // Measure once the handwriting font is ready, or the character edges would be wrong.
    if (document.fonts?.load) document.fonts.load('25px Kalam').then(start, start);
    else start();
    return () => {
      cancelled = true;
      made.forEach((a) => a.cancel());
      delete el.dataset.live;
    };
  }, [animate, timing, run]);

  // For the student in a hurry: everything is written at once.
  const finish = () =>
    allAnimations(paperRef.current).forEach((a) => {
      try {
        a.finish();
      } catch {
        /* an animation that cannot finish is left as is */
      }
    });
  const onPaperKey = (e: KeyboardEvent) => {
    if (animate && (e.key === 'Enter' || e.key === 'Escape')) finish();
  };

  return (
    <section
      className={`sheet sheet--${accent}`}
      aria-label={`Sheet: ${sheet.title}`}
      data-testid="sheet"
    >
      <header className="sheet__bar">
        <div className="sheet__title">
          <PenLine size={16} aria-hidden />
          <span>{sheet.title || (feedback ? 'Your work' : 'On paper')}</span>
        </div>
        <div className="sheet__tools">
          <button
            type="button"
            className={`sheet__toggle ${plain ? 'is-on' : ''}`}
            aria-pressed={plain}
            onClick={() => setPlain((p) => !p)}
          >
            <Type size={14} aria-hidden /> Plain text
          </button>
          {onClose && (
            <button
              type="button"
              className="sheet__close"
              aria-label="Close the sheet"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          )}
        </div>
        {!plain && (
          <div className="sheet__prefs">
            <div className="sheet__seg" role="group" aria-label="Paper" data-testid="sheet-paper-format">
              {PAPER_OPTIONS.map(({ id, label, title, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`sheet__seg-btn ${paper === id ? 'is-on' : ''}`}
                  aria-pressed={paper === id}
                  title={title}
                  data-testid={`paper-${id}`}
                  onClick={() => setSheetPrefs({ paper: id })}
                >
                  <Icon size={13} aria-hidden />
                  {label}
                </button>
              ))}
            </div>
            {!reduced && (
              <label className="sheet__speed" title="Writing speed">
                <Gauge size={14} aria-hidden />
                <span className="sr-only">Writing speed</span>
                <select
                  value={speed}
                  onChange={(e) => setSheetPrefs({ speed: e.target.value as Speed })}
                  data-testid="sheet-speed"
                >
                  {(Object.keys(SPEEDS) as Speed[]).map((s) => (
                    <option key={s} value={s}>
                      {SPEED_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </header>

      {plain ? (
        <ol className="sheet__plain">
          {lines.map((l, i) => (
            <li key={i} className={l.kind === 'note' ? 'is-note' : undefined}>
              {l.text}
              {feedback &&
                [...(marksByLine.get(i + 1)?.marks ?? []), marksByLine.get(i + 1)?.gap]
                  .filter((a): a is Annotation => Boolean(a))
                  .map((a, j) => (
                    <span key={j} className="sheet__plain-ann">
                      {' '}
                      ← {markLabel(a.mark)}
                      {a.note ? `: ${a.note}` : ''}
                    </span>
                  ))}
            </li>
          ))}
        </ol>
      ) : (
        <div
          ref={paperRef}
          key={String(run.key)}
          className={`sheet__paper paper--${paper} ${animate ? 'is-writing' : 'is-static'}`}
          data-paper={paper}
          data-testid="sheet-paper"
          tabIndex={0}
          title={animate ? 'Click to finish writing' : undefined}
          onClick={animate ? finish : undefined}
          onKeyDown={onPaperKey}
        >
          {lines.map((l, i) => {
            const lt = timing.lines[i];
            const e = marksByLine.get(i + 1);
            const marks = e?.marks ?? [];
            const tutor = l.kind !== 'student';
            return (
              <Fragment key={i}>
                <div className={`sheet__line sheet__line--${l.kind}`}>
                  {feedback && (
                    <span className="sheet__num" aria-hidden>
                      {i + 1}
                    </span>
                  )}
                  <span className="sheet__ink" data-line={tutor ? i : undefined}>
                    {l.text}
                    {marks.map((a, j) => (
                      <Mark key={j} mark={a.mark} delay={lt.marks[j]} />
                    ))}
                  </span>
                  {tutor && animate && <PenLine className="sheet__pen" aria-hidden />}
                  {marks.map((a, j) =>
                    a.note ? (
                      <span
                        key={j}
                        className={`sheet__note sheet__note--${a.mark}`}
                        title={a.note}
                        style={{ '--delay': sec(lt.marks[j] + PACE.markMs * 0.75) } as CSSProperties}
                      >
                        {a.note}
                      </span>
                    ) : null,
                  )}
                </div>
                {e?.gap && (
                  <Gap note={e.gap.note || 'a step is missing here'} delay={lt.marks[marks.length]} />
                )}
              </Fragment>
            );
          })}
        </div>
      )}
    </section>
  );
}

function allAnimations(el: HTMLElement | null): Animation[] {
  return el && typeof el.getAnimations === 'function' ? el.getAnimations({ subtree: true }) : [];
}

/**
 * Animates one written line: a clip-path edge and the pen move from one character edge to
 * the next at the scheduled times, and hold still during the pauses.
 */
function writeLine(ink: HTMLElement, lt: LineTiming): Animation[] {
  const text = ink.firstChild;
  if (!(text instanceof Text)) return [];
  const box = ink.getBoundingClientRect();
  const width = ink.offsetWidth;
  const scale = box.width ? width / box.width : 1;
  const range = document.createRange();
  const edges: number[] = [];
  let offset = 0;
  for (const ch of Array.from(text.data)) {
    range.setStart(text, offset);
    range.setEnd(text, offset + ch.length);
    edges.push((range.getBoundingClientRect().right - box.left) * scale);
    offset += ch.length;
  }
  if (edges.length !== lt.ends.length) throw new Error('sheet: text and schedule differ');

  const T = Math.max(lt.dur, 1);
  const at = (ms: number) => Math.min(1, Math.max(0, ms / T));
  const clip = (x: number) => `inset(-20px ${width - x}px -20px -24px)`;
  // The pen is a sibling of the text (outside the clip); its nib follows the edge.
  const penEl = ink.parentElement?.querySelector('.sheet__pen');
  const dx = ink.offsetLeft;
  const pen = (x: number) => `translate(${dx + x - 3}px, -6px) rotate(8deg)`;
  const inkFrames: Keyframe[] = [{ offset: 0, clipPath: clip(0) }];
  const penFrames: Keyframe[] = [{ offset: 0, transform: pen(0), opacity: 1 }];
  lt.ends.forEach((end, k) => {
    const prevEdge = k ? edges[k - 1] : 0;
    const prevEnd = k ? lt.ends[k - 1] : 0;
    if (lt.starts[k] > prevEnd) {
      // A pause: the pen rests where it stopped.
      inkFrames.push({ offset: at(lt.starts[k]), clipPath: clip(prevEdge) });
      penFrames.push({ offset: at(lt.starts[k]), transform: pen(prevEdge), opacity: 1 });
    }
    inkFrames.push({ offset: at(end), clipPath: clip(edges[k]) });
    penFrames.push({ offset: at(end), transform: pen(edges[k]), opacity: 1 });
  });
  // Fully open at the end, with room for marks that reach past the text.
  inkFrames.push({ offset: 1, clipPath: 'inset(-20px -60px -20px -24px)' });
  penFrames.push({ offset: 1, transform: pen(edges[edges.length - 1] ?? 0), opacity: 0 });

  const opts: KeyframeAnimationOptions = { delay: lt.start, duration: T, easing: 'linear' };
  const out = [ink.animate(inkFrames, { ...opts, fill: 'both' })];
  if (penEl) out.push(penEl.animate(penFrames, { ...opts, fill: 'forwards' }));
  return out;
}

function markLabel(m: string) {
  return m === 'circle'
    ? 'look here'
    : m === 'strike'
      ? 'not right'
      : m === 'check'
        ? 'correct'
        : 'a step is missing';
}

/** Hand-drawn marks: SVG paths revealed with stroke-dasharray, slightly irregular on purpose. */
function Mark({ mark, delay }: { mark: 'circle' | 'strike' | 'check' | 'gap'; delay: number }) {
  const style = { '--delay': sec(delay), '--mdur': sec(PACE.markMs) } as CSSProperties;
  if (mark === 'circle')
    return (
      <svg
        className="sheet__mark sheet__mark--circle"
        viewBox="0 0 200 60"
        preserveAspectRatio="none"
        style={style}
        aria-hidden
      >
        <path
          pathLength={1}
          d="M14 34 C 12 10, 110 2, 184 14 C 204 22, 196 50, 112 56 C 40 60, 4 50, 10 30 C 13 22, 30 14, 52 10"
        />
      </svg>
    );
  if (mark === 'strike')
    return (
      <svg
        className="sheet__mark sheet__mark--strike"
        viewBox="0 0 200 20"
        preserveAspectRatio="none"
        style={style}
        aria-hidden
      >
        <path pathLength={1} d="M2 12 C 50 8, 120 13, 198 7" />
      </svg>
    );
  // check
  return (
    <svg className="sheet__mark sheet__mark--check" viewBox="0 0 30 30" style={style} aria-hidden>
      <path pathLength={1} d="M4 16 L 12 24 L 27 5" />
    </svg>
  );
}

/** Gap marker between this line and the next: a caret in the margin and a note. */
function Gap({ note, delay }: { note: string; delay: number }) {
  return (
    <div
      className="sheet__line sheet__gap"
      style={{ '--delay': sec(delay), '--mdur': sec(PACE.markMs) } as CSSProperties}
    >
      <svg className="sheet__caret" viewBox="0 0 40 24" aria-hidden>
        <path pathLength={1} d="M4 20 L 20 4 L 36 20" />
      </svg>
      <span className="sheet__gap-note">{note}</span>
    </div>
  );
}
