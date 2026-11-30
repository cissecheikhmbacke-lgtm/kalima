/*
  Sheet.tsx: the paper of the board (design section 4), where the tutor writes beside the
  student, line by line, like a teacher with a pen. The board around it (toolbar, writing
  tray, Next line) is Board.tsx; this file draws the paper and runs the writing engine.

  What sits on the paper, top to bottom, every row on a 38 px rule:
    - a header row: the exercise on the left, "Kalima · step n of m" on the right;
    - the student's lines, numbered: typed lines in Kalam (dark ink) or handwritten lines
      (their own strokes, 1 to 4 rows high). The tutor's marks sit on them after a check:
      a circled note ("sign?"), a strike-through, a check mark, or a gap marker between lines;
    - the tutor's block: an optional drawing (domain/figure.ts) then its lines in blue.
  A long line never shrinks and never overflows: it continues on the next rule (wrap.ts).

  The writing engine (kept from the first Sheet, only restyled):
    - About 9 characters per second (Calm 6, Normal 9, Quick 14), ±20 % per character,
      120 ms pauses after "=", "→" and at the end of a term, 500 ms between lines, marks drawn
      in 600 ms each (sheetTiming.ts).
    - Each line is one real text node. Its character edges are measured with a Range, and a
      Web Animation moves a clip-path edge (and the pen) from one edge to the next at the
      scheduled times. Marks and drawings are CSS animations with scheduled delays, held
      until the line animations start so everything stays in step.
    - Only rows flagged `animate` are written; the rest is already on the paper. A click on
      the paper (or Enter) finishes the writing at once; a speed change re-times it.

  Accessibility: every line is real text, the drawing has a text alternative, "Plain text"
  (in the board footer) shows the same content in the UI font, and prefers-reduced-motion
  turns all animation off (here and in sheet.css).
*/
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Sheet as SheetData } from '../domain/schemas';
import { FIGURE_H, FIGURE_W, shapeLength, shapePath, type Figure } from '../domain/figure';
import { SPEEDS, useReducedMotion, useSheetPrefs, type Paper } from './sheetPrefs';
import { PACE, scheduleSheet, type LineInput, type LineTiming } from './sheetTiming';
import { kalamMeasure, wrapLine } from './board/wrap';
import type { InkLine } from './board/ink';
import { pageRows } from './board/notebook';
import './sheet.css';

export type Annotation = NonNullable<SheetData['annotations']>[number];

/** One thing on the paper. Text rows may take several rules once wrapped. */
export type PaperRow =
  | {
      id: string;
      type: 'text';
      who: 'student' | 'tutor';
      text: string;
      /** A side remark of the tutor (smaller, grey-blue). */
      note?: boolean;
      num?: number;
      marks?: Annotation[];
      /** Written in this run (otherwise it is already on the paper). */
      animate?: boolean;
      /** Its marks are drawn in this run. */
      marksAnimate?: boolean;
      minRow?: number;
    }
  | {
      id: string;
      type: 'ink';
      ink: InkLine;
      num?: number;
      marks?: Annotation[];
      marksAnimate?: boolean;
      minRow?: number;
    }
  | { id: string; type: 'figure'; figure: Figure; animate?: boolean; minRow?: number };
/*
  minRow (notebook, N1): the first content row (0 = the rule under the header) this row may
  start on. Rows go down the page in order; when ink was written before a row, the row is
  moved under it, on the first free rule, so it never covers the student's handwriting.
*/

export type SheetProps = {
  title: string;
  progress?: string;
  rows: PaperRow[];
  /** Changes each time something new must be written, to start a new run of the engine. */
  runKey: string | number;
  plain?: boolean;
  /** Eraser tool: the student's rows can be removed with a click. */
  erasing?: boolean;
  onErase?: (id: string) => void;
  /** Extra content under a student's row (the "Type what you wrote" field). */
  below?: (id: string) => ReactNode;
  /** Shown on an empty paper. */
  empty?: ReactNode;
  /** Content rows used by the free ink, so the page grows under it. */
  inkEnd?: number;
  /**
   * The ink layer over the paper (notebook, N1). It gets the number of rules on the page and
   * where each row ended up (row id -> page y of its rule), to place marks next to the ink.
   */
  layer?: (rows: number, rowY: Map<string, number>) => ReactNode;
  /** This page's paper (notebook tabs keep their own); the student's default otherwise. */
  paper?: Paper;
  /** Zoom of the page (N6), 0.75 to 2. The page keeps its layout; only its size changes. */
  zoom?: number;
};

const ROW = 38;
const HAND = 23; // px, the size of the handwriting
const NOTE = 18; // px, the size of the tutor's side notes and marks' notes
const sec = (ms: number) => `${(ms / 1000).toFixed(3)}s`;

/** A visual row on one rule (or several, for ink and drawings). */
type Visual =
  | {
      k: 'line';
      key: string;
      rowId: string;
      text: string;
      who: 'student' | 'tutor';
      note: boolean;
      num?: number;
      last: boolean;
      marks: Annotation[];
      marksAnim: boolean;
      inlineNotes: boolean;
      animate: boolean;
    }
  | {
      k: 'note';
      key: string;
      rowId: string;
      text: string;
      mark: Annotation['mark'];
      parentKey: string;
      markIndex: number;
      animate: boolean;
    }
  | { k: 'gap'; key: string; note: string; line?: number; animate: boolean }
  | {
      k: 'ink';
      key: string;
      rowId: string;
      ink: InkLine;
      num?: number;
      marks: Annotation[];
      line?: number;
      marksAnim: boolean;
    }
  | { k: 'figure'; key: string; figure: Figure; animate: boolean }
  | { k: 'space'; key: string; rows: number };

const visualRows = (v: Visual) =>
  v.k === 'space' ? v.rows : v.k === 'figure' ? 4 : v.k === 'ink' ? v.ink.rows : 1;

export function Sheet({
  title,
  progress,
  rows,
  runKey,
  plain = false,
  erasing = false,
  onErase,
  below,
  empty,
  inkEnd = 0,
  layer,
  paper: pagePaper,
  zoom = 1,
}: SheetProps) {
  const prefs = useSheetPrefs();
  const { speed, pen } = prefs;
  const paper = pagePaper ?? prefs.paper;
  const reduced = useReducedMotion();
  const cps = SPEEDS[speed];

  // One run per runKey. It keeps the speed it was scheduled at; a later speed change
  // re-times the running animations instead of restarting them.
  const [run, setRun] = useState(() => ({ key: runKey, cps }));
  if (run.key !== runKey) setRun({ key: runKey, cps });
  const [doneRun, setDoneRun] = useState<object | null>(null);
  const anyAnim = rows.some(
    (r) => (r.type !== 'ink' && r.animate) || (r.type !== 'figure' && r.marksAnimate),
  );
  const animate = !plain && !reduced && anyAnim && doneRun !== run;

  // Width available for the handwriting, to wrap long lines onto the next rule.
  // (The paper is re-created for each run, so the stable section around it is observed.)
  const paperRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const [avail, setAvail] = useState(360);
  const [fontsReady, setFontsReady] = useState(0);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth) setAvail(Math.max(120, el.clientWidth - 2 - 36 - 26 - 12));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [plain]);
  useEffect(() => {
    let alive = true;
    document.fonts?.load(`${HAND}px Kalam`).then(
      () => alive && setFontsReady((n) => n + 1),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  const visuals = useMemo<Visual[]>(() => {
    void fontsReady; // re-measure once the handwriting font is there
    const hand = kalamMeasure(HAND);
    const small = kalamMeasure(NOTE);
    const out: Visual[] = [];
    let at = 0;
    const push = (v: Visual) => {
      out.push(v);
      at += visualRows(v);
    };
    for (const r of rows) {
      if (r.minRow !== undefined && r.minRow > at)
        push({ k: 'space', key: `${r.id}:space`, rows: r.minRow - at });
      if (r.type === 'figure') {
        push({ k: 'figure', key: r.id, figure: r.figure, animate: Boolean(r.animate) });
        continue;
      }
      const marks = (r.marks ?? []).filter((a) => a.mark !== 'gap');
      const gap = (r.marks ?? []).find((a) => a.mark === 'gap');
      const marksAnim = Boolean(r.marksAnimate);
      if (r.type === 'ink') {
        push({ k: 'ink', key: r.id, rowId: r.id, ink: r.ink, num: r.num, marks, marksAnim });
      } else {
        const size = r.note ? NOTE : HAND;
        const parts = wrapLine(r.text, avail - (r.note ? 24 : 0), r.note ? small : hand);
        // Notes of the marks stay on the line when they fit, else they take the next rules.
        const noteText = marks
          .map((a) => a.note)
          .filter(Boolean)
          .join('  ');
        const lastW = (size === HAND ? hand : small)(parts[parts.length - 1]);
        const inlineNotes = !noteText || lastW + 30 + small(noteText) + 24 <= avail;
        parts.forEach((p, i) =>
          push({
            k: 'line',
            key: `${r.id}:${i}`,
            rowId: r.id,
            text: p || ' ',
            who: r.who,
            note: Boolean(r.note),
            num: i === 0 ? r.num : undefined,
            last: i === parts.length - 1,
            marks: i === parts.length - 1 ? marks : [],
            marksAnim,
            inlineNotes,
            animate: Boolean(r.animate),
          }),
        );
        if (!inlineNotes)
          marks.forEach((a, mi) => {
            if (!a.note) return;
            wrapLine(a.note, avail - 24, small).forEach((p, j) =>
              push({
                k: 'note',
                key: `${r.id}:n${mi}:${j}`,
                rowId: r.id,
                text: p,
                mark: a.mark,
                parentKey: `${r.id}:${parts.length - 1}`,
                markIndex: mi,
                animate: marksAnim,
              }),
            );
          });
      }
      if (gap)
        push({
          k: 'gap',
          key: `${r.id}:gap`,
          note: gap.note || 'a step is missing here',
          animate: marksAnim,
        });
    }
    return out;
  }, [rows, avail, fontsReady]);

  // Where each row ended up: row id -> page y of the rule under its last part. And the page
  // length: the content, the ink, then room to write (it grows 10 rules at a time).
  const { rowY, contentRows } = useMemo(() => {
    const m = new Map<string, number>();
    let at = 0;
    for (const v of visuals) {
      at += visualRows(v);
      if (v.k === 'line' || v.k === 'ink') m.set(v.rowId, (at + 1) * ROW);
    }
    return { rowY: m, contentRows: at };
  }, [visuals]);
  const total = pageRows(Math.max(contentRows, inkEnd));

  // The schedule: one engine line per written rule, plus silent entries carrying marks.
  const { timing, lineOf } = useMemo(() => {
    const inputs: LineInput[] = [];
    const lineOf = new Map<string, number>();
    visuals.forEach((v, i) => {
      if (v.k === 'line') {
        const next = visuals[i + 1];
        lineOf.set(v.key, inputs.length);
        inputs.push({
          text: v.text,
          student: !v.animate,
          marks: v.marksAnim ? v.marks.length : 0,
          joinNext: next?.k === 'line' && next.rowId === v.rowId,
        });
      } else if (v.k === 'ink' && v.marksAnim && v.marks.length) {
        lineOf.set(v.key, inputs.length);
        inputs.push({ text: '', student: true, marks: v.marks.length });
      } else if (v.k === 'gap' && v.animate) {
        lineOf.set(v.key, inputs.length);
        inputs.push({ text: '', student: true, marks: 1 });
      }
    });
    const t = scheduleSheet(inputs, run.cps);
    // A drawing made in this run comes first: everything else waits for it.
    const fig = visuals.find(
      (v): v is Extract<Visual, { k: 'figure' }> => v.k === 'figure' && v.animate,
    );
    const figMs = fig ? figureTiming(fig.figure).total : 0;
    if (figMs)
      for (const l of t.lines) {
        l.start += figMs;
        l.marks = l.marks.map((m) => m + figMs);
      }
    return { timing: t, lineOf };
  }, [visuals, run.cps]);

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
      setDoneRun(run); // no Web Animations (old browser, tests): show the finished paper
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
    if (document.fonts?.load) document.fonts.load(`${HAND}px Kalam`).then(start, start);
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

  if (plain)
    return (
      <section
        className="sheet sheet--plain"
        aria-label={`Board: ${title}`}
        data-testid="sheet"
        translate="no"
      >
        <div className="sheet__plainhead">
          <span>{title}</span>
          {progress && <span>{progress}</span>}
        </div>
        <ol className="sheet__plain">
          {rows.map((r) =>
            r.type === 'figure' ? (
              <li key={r.id} className="is-figure">
                Drawing: {r.figure.alt}
              </li>
            ) : (
              <li
                key={r.id}
                className={r.type === 'text' && r.who === 'tutor' ? 'is-tutor' : undefined}
              >
                {r.type === 'text' ? r.text : r.ink.typed || 'Handwritten line'}
                {(r.marks ?? []).map((a, j) => (
                  <span key={j} className="sheet__plain-ann">
                    {' '}
                    ← {markLabel(a.mark)}
                    {a.note ? `: ${a.note}` : ''}
                  </span>
                ))}
              </li>
            ),
          )}
        </ol>
      </section>
    );

  return (
    <section
      ref={boxRef}
      className="sheet"
      aria-label={`Board: ${title}`}
      data-testid="sheet"
      translate="no"
    >
      <div
        ref={paperRef}
        key={String(run.key)}
        className={`sheet__paper ${animate ? 'is-writing' : 'is-static'} ${pen ? '' : 'pen-off'} ${erasing ? 'is-erasing' : ''}`}
        data-paper={paper}
        data-testid="sheet-paper"
        tabIndex={0}
        title={animate ? 'Click to finish writing' : undefined}
        onClick={animate ? finish : undefined}
        onKeyDown={onPaperKey}
      >
        {/* The page itself: the rules, the rows and the ink, zoomed together (N6). */}
        <div className={`sheet__zoom paper--${paper}`} style={zoom !== 1 ? { zoom } : undefined}>
          <div className="sheet__head">
            <span className="sheet__head-title">{title}</span>
            {progress && <span data-testid="board-progress">{progress}</span>}
          </div>
          {visuals.length === 0 && empty}
          {visuals.map((v) => {
            if (v.k === 'space')
              return (
                <div
                  key={v.key}
                  className="sheet__space"
                  style={{ height: v.rows * ROW }}
                  aria-hidden
                />
              );
            if (v.k === 'figure')
              return <FigureView key={v.key} figure={v.figure} animate={animate && v.animate} />;
            if (v.k === 'gap') {
              const li = lineOf.get(v.key);
              const delay = li !== undefined ? timing.lines[li].marks[0] : 0;
              return <Gap key={v.key} note={v.note} delay={delay} done={!v.animate} />;
            }
            if (v.k === 'note') {
              const pl = lineOf.get(v.parentKey);
              const at =
                pl !== undefined
                  ? (timing.lines[pl].marks[v.markIndex] ?? 0) + PACE.markMs * 0.75
                  : 0;
              return (
                <div
                  key={v.key}
                  className={`sheet__line sheet__line--note-row ${v.animate ? '' : 'is-done'}`}
                >
                  <span className="sheet__num" aria-hidden />
                  <span
                    className={`sheet__note sheet__note--${v.mark}`}
                    style={{ '--delay': sec(at) } as CSSProperties}
                  >
                    {v.text}
                  </span>
                </div>
              );
            }
            const erasable = erasing && onErase && (v.k === 'ink' || v.who === 'student');
            const rowProps = erasable
              ? {
                  'data-row-id': v.rowId,
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': 'Erase this line',
                  onClick: (e: React.MouseEvent) => {
                    e.stopPropagation();
                    onErase!(v.rowId);
                  },
                  onKeyDown: (e: KeyboardEvent) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onErase!(v.rowId);
                    }
                  },
                }
              : {};
            if (v.k === 'ink') {
              const li = lineOf.get(v.key);
              const lt = li !== undefined ? timing.lines[li] : undefined;
              return (
                <Fragment key={v.key}>
                  <div
                    className={`sheet__line sheet__line--ink ${erasable ? 'is-erasable' : ''}`}
                    style={{ height: v.ink.rows * ROW }}
                    {...rowProps}
                  >
                    <span className="sheet__num" aria-hidden>
                      {v.num}
                    </span>
                    <span className="sheet__ink sheet__ink--hand">
                      <svg
                        viewBox={v.ink.vb}
                        style={{ height: v.ink.rows * ROW - 4, width: v.ink.w }}
                        preserveAspectRatio="xMinYMax meet"
                        role="img"
                        aria-label={
                          v.ink.typed ? `Handwritten: ${v.ink.typed}` : 'Handwritten line'
                        }
                      >
                        {v.ink.paths.map((d, j) => (
                          <path key={j} d={d} />
                        ))}
                      </svg>
                      {v.marks.map((a, j) =>
                        a.mark === 'circle' && a.note ? null : (
                          <Mark
                            key={j}
                            mark={a.mark}
                            delay={lt?.marks[j] ?? 0}
                            done={!v.marksAnim}
                          />
                        ),
                      )}
                    </span>
                    {v.marks.map((a, j) =>
                      a.note ? (
                        <MarkNote key={j} a={a} delay={lt?.marks[j] ?? 0} done={!v.marksAnim} />
                      ) : null,
                    )}
                  </div>
                  {below?.(v.rowId)}
                </Fragment>
              );
            }
            const li = lineOf.get(v.key)!;
            const lt = timing.lines[li];
            const tutor = v.who === 'tutor';
            return (
              <Fragment key={v.key}>
                <div
                  className={`sheet__line sheet__line--${v.who} ${v.note ? 'sheet__line--note' : ''} ${erasable ? 'is-erasable' : ''}`}
                  data-testid={tutor ? 'tutor-line' : 'student-line'}
                  {...rowProps}
                >
                  <span className="sheet__num" aria-hidden>
                    {v.num}
                  </span>
                  <span className="sheet__ink" data-line={v.animate ? li : undefined}>
                    {v.text}
                    {v.marks.map((a, j) =>
                      a.mark === 'circle' && a.note && v.inlineNotes ? null : (
                        <Mark key={j} mark={a.mark} delay={lt.marks[j] ?? 0} done={!v.marksAnim} />
                      ),
                    )}
                  </span>
                  {v.animate && animate && <PenIcon />}
                  {v.inlineNotes &&
                    v.marks.map((a, j) =>
                      a.note ? (
                        <MarkNote key={j} a={a} delay={lt.marks[j] ?? 0} done={!v.marksAnim} />
                      ) : null,
                    )}
                </div>
                {v.last && v.who === 'student' && below?.(v.rowId)}
              </Fragment>
            );
          })}
          <div
            className="sheet__more"
            style={{ height: Math.max(0, total - contentRows) * ROW }}
            aria-hidden
          />
          {layer?.(total + 1, rowY)}
        </div>
      </div>
    </section>
  );
}

/** The small night pen that rides the writing edge (hidden with the Pen toggle off). */
function PenIcon({ className = 'sheet__pen' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path d="M3 21l4-1 11-11-3-3L4 17z" style={{ fill: 'var(--pen-ink)' }} />
      <path d="M14 6l3 3" style={{ stroke: 'var(--pen-line)' }} strokeWidth="1.2" />
    </svg>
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
  const pen = (x: number) => `translate(${dx + x - 3}px, 0px)`;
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
export function Mark({
  mark,
  delay,
  done,
}: {
  mark: Annotation['mark'];
  delay: number;
  done?: boolean;
}) {
  const style = { '--delay': sec(delay), '--mdur': sec(PACE.markMs) } as CSSProperties;
  const cls = done ? ' is-done' : '';
  if (mark === 'circle')
    return (
      <svg
        className={`sheet__mark sheet__mark--circle${cls}`}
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
        className={`sheet__mark sheet__mark--strike${cls}`}
        viewBox="0 0 200 20"
        preserveAspectRatio="none"
        style={style}
        aria-hidden
      >
        <path pathLength={1} d="M2 12 C 50 8, 120 13, 198 7" />
      </svg>
    );
  if (mark === 'gap') return null;
  return (
    <svg
      className={`sheet__mark sheet__mark--check${cls}`}
      viewBox="0 0 30 30"
      style={style}
      aria-hidden
    >
      <path pathLength={1} d="M4 16 L 12 24 L 27 5" />
    </svg>
  );
}

/** The tutor's word next to a student's line. A circle mark with a note circles the note ("sign?"). */
export function MarkNote({ a, delay, done }: { a: Annotation; delay: number; done: boolean }) {
  return (
    <span
      className={`sheet__note sheet__note--${a.mark} ${done ? 'is-done' : ''}`}
      title={a.note}
      style={
        { '--delay': sec(delay + (a.mark === 'circle' ? 0 : PACE.markMs * 0.75)) } as CSSProperties
      }
    >
      {a.note}
      {a.mark === 'circle' && <Mark mark="circle" delay={delay} done={done} />}
    </span>
  );
}

/** Gap marker between this line and the next: a caret in the margin and a note. */
function Gap({ note, delay, done }: { note: string; delay: number; done: boolean }) {
  return (
    <div
      className={`sheet__line sheet__gap ${done ? 'is-done' : ''}`}
      style={{ '--delay': sec(delay), '--mdur': sec(PACE.markMs) } as CSSProperties}
    >
      <svg className="sheet__caret" viewBox="0 0 40 24" aria-hidden>
        <path pathLength={1} d="M4 20 L 20 4 L 36 20" />
      </svg>
      <span className="sheet__gap-note">{note}</span>
    </div>
  );
}

// ---------- Drawings ----------

/** When each shape of a drawing starts and how long it takes (strokes first, then labels). */
export function figureTiming(fig: Figure): { starts: number[]; durs: number[]; total: number } {
  // starts/durs are listed for the strokes, in drawing order; labels follow 200 ms apart.
  const starts: number[] = [];
  const durs: number[] = [];
  let t = PACE.start;
  fig.shapes.forEach((s) => {
    if (s.type === 'label') return;
    const d = Math.min(2400, Math.max(250, shapeLength(s) * 5.5));
    starts.push(t);
    durs.push(d);
    t += d + 80;
  });
  const labels = fig.shapes.filter((s) => s.type === 'label').length;
  return { starts, durs, total: t + labels * 200 + 300 };
}

/**
 * A drawing on the paper, 4 rules high: blue strokes drawn with stroke-dashoffset, then the
 * labels fade in. The pen rides along the first outline with CSS offset-path.
 */
export function FigureView({ figure, animate }: { figure: Figure; animate: boolean }) {
  const tm = figureTiming(figure);
  // Shapes in drawing order: strokes keep their order, labels come after.
  const order = figure.shapes.map((s, i) => ({ s, i }));
  const first = figure.shapes.findIndex(
    (s) => s.type === 'polygon' || s.type === 'segment' || s.type === 'circle',
  );
  const firstPath = first >= 0 ? shapePath(figure.shapes[first]) : '';
  const strokeIdx = order.filter((o) => o.s.type !== 'label').map((o) => o.i);
  const labelIdx = order.filter((o) => o.s.type === 'label').map((o) => o.i);
  const timeOf = (i: number) => {
    const k = strokeIdx.indexOf(i);
    if (k >= 0) return { start: tm.starts[k], dur: tm.durs[k] };
    const j = labelIdx.indexOf(i);
    const base = strokeIdx.length
      ? tm.starts[strokeIdx.length - 1] + tm.durs[strokeIdx.length - 1] + 80
      : PACE.start;
    return { start: base + j * 200, dur: 300 };
  };
  // The drawing area: 230 x 152 px, the 200 x 150 figure box with room for labels.
  const vb = `-15 -1 ${FIGURE_W + 30} ${FIGURE_H + 2}`;
  return (
    <div
      className={`sheet__figure ${animate ? 'is-drawing' : 'is-done'}`}
      data-testid="board-figure"
    >
      <svg viewBox={vb} width={FIGURE_W + 30} height={ROW * 4} role="img" aria-label={figure.alt}>
        {figure.shapes.map((s, i) => {
          const t = timeOf(i);
          const style = { '--delay': sec(t.start), '--mdur': sec(t.dur) } as CSSProperties;
          if (s.type === 'label')
            return (
              <text
                key={i}
                className="fig__label"
                x={s.points[0].x}
                y={s.points[0].y}
                style={style}
              >
                {s.text}
              </text>
            );
          return (
            <path
              key={i}
              className={`fig__stroke fig__stroke--${s.type}`}
              d={shapePath(s)}
              pathLength={1}
              style={style}
            />
          );
        })}
      </svg>
      {animate && firstPath && (
        <svg
          className="fig__pen"
          viewBox="0 0 24 24"
          aria-hidden
          style={
            {
              offsetPath: `path('${offsetPathFor(figure.shapes[first], 15)}')`,
              '--delay': sec(timeOf(first).start),
              '--mdur': sec(timeOf(first).dur),
            } as CSSProperties
          }
        >
          <path d="M3 21l4-1 11-11-3-3L4 17z" style={{ fill: 'var(--pen-ink)' }} />
          <path d="M14 6l3 3" style={{ stroke: 'var(--pen-line)' }} strokeWidth="1.2" />
        </svg>
      )}
    </div>
  );
}

/** The outline of a shape in the drawing's pixel space (the viewBox starts at -15). */
function offsetPathFor(s: Figure['shapes'][number], dx: number): string {
  const moved = { ...s, points: s.points.map((p) => ({ x: p.x + dx, y: p.y + 1 })) };
  return shapePath(moved);
}
