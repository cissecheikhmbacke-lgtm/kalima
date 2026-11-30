/*
  LandingDial.tsx: "Every subject, every level" as a subject dial (Après-midi, W1).

  Desktop: a half dial on the left, like a watch crown. The subjects sit on a half circle, the
  active one at the middle right, in blue and larger; its neighbours fade (55 %, then 25 %).
  Two thin blue curves start from the active subject and go right, one to the Exercise card
  (top), one to the Board card (bottom). When the dial turns, the curves redraw (0.8 s), then
  the cards change: the statement fades in, then the board writes its two lines in Kalam
  with the pen (the student's line in ink, the tutor's in blue). Geometry, Physics and
  Biology draw a figure first, with the app's own figure renderer.

  The dial never ends: after the last subject comes the first. Each subject sits at an
  offset from the active one, wrapped into the 12 slots, and only offsets -2..2 are seen: a
  subject that wraps travels at opacity 0, so nothing jumps.

  It turns by itself every 5 s and pauses on hover, on focus, and off screen. Mouse wheel
  (one step per notch), drag, click, arrow keys, swipe, and Up / Down buttons.
  role="listbox", the active subject announced politely. Phones: a horizontal arc at the
  top, the curves go down to the Exercise card, then the Board card. Reduced motion: no
  auto-turn, no drawing, the content changes at once.
*/
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import type { Figure } from '../domain/figure';
import { FigureView, figureTiming } from '../ui/Sheet';
import { prefersReducedMotion } from '../ui/reveal';
import { cx } from '../ui/components';
import geometry from '../demo/geometry.json';

/** The Pythagoras triangle of the Geometry demo class (GEO305). */
const GEO_FIGURE = (geometry.packs[0].content as unknown as { notions: { board?: { figure: Figure } }[] }).notions[0].board!.figure;

const FORCE: Figure = {
  alt: 'A block on the ground with an arrow pushing it to the right',
  shapes: [
    { type: 'segment', points: [{ x: 10, y: 118 }, { x: 190, y: 118 }] },
    { type: 'polygon', points: [{ x: 40, y: 72 }, { x: 96, y: 72 }, { x: 96, y: 118 }, { x: 40, y: 118 }] },
    { type: 'segment', points: [{ x: 96, y: 95 }, { x: 170, y: 95 }] },
    { type: 'polygon', points: [{ x: 172, y: 95 }, { x: 160, y: 88 }, { x: 160, y: 102 }] },
    { type: 'label', points: [{ x: 128, y: 82 }], text: 'v' },
    { type: 'label', points: [{ x: 56, y: 100 }], text: 'bike' },
  ],
};

const CELL: Figure = {
  alt: 'The outline of a cell with its nucleus and a mitochondrion',
  shapes: [
    { type: 'circle', points: [{ x: 88, y: 75 }], r: 62 },
    { type: 'circle', points: [{ x: 70, y: 66 }], r: 17 },
    {
      type: 'polygon',
      points: [
        { x: 104, y: 98 },
        { x: 116, y: 90 },
        { x: 132, y: 92 },
        { x: 138, y: 100 },
        { x: 130, y: 108 },
        { x: 114, y: 108 },
      ],
    },
    { type: 'label', points: [{ x: 50, y: 36 }], text: 'nucleus' },
    { type: 'label', points: [{ x: 150, y: 128 }], text: 'mitochondrion' },
  ],
};

export type Subject = { id: string; name: string; level: string; statement: string; lines: [string, string]; figure?: Figure };

/** Twelve subjects, each an original exercise and two board lines, never the final answer. */
export const SUBJECTS: Subject[] = [
  { id: 'algebra', name: 'Algebra', level: 'Middle school', statement: 'Solve 2(x − 3) = 10', lines: ['2x − 6 = 10', 'What undoes − 6 ?'] },
  { id: 'geometry', name: 'Geometry', level: 'High school', statement: 'Right triangle, legs 3 and 4. Find c.', lines: ['a² + b² = c²', '3² + 4² = c²'], figure: GEO_FIGURE },
  { id: 'physics', name: 'Physics', level: 'High school', statement: 'A cyclist rides 30 km in 1.5 h. Average speed?', lines: ['v = d / t', 'v = 30 km / 1.5 h'], figure: FORCE },
  { id: 'chemistry', name: 'Chemistry', level: 'High school', statement: 'Balance H₂ + O₂ → H₂O', lines: ['? H₂ + O₂ → ? H₂O', 'Count the O atoms first'] },
  { id: 'biology', name: 'Biology', level: 'High school', statement: 'Why does a cell need mitochondria?', lines: ['Glucose + O₂ → energy (ATP)', 'Where does that happen?'], figure: CELL },
  { id: 'probability', name: 'Probability', level: 'High school', statement: 'Two dice, P(sum = 7)?', lines: ['6 × 6 = 36 outcomes', 'Which pairs give 7 ?'] },
  { id: 'algorithms', name: 'Algorithms', level: 'University', statement: 'Complexity of two nested loops over n', lines: ['for i in 1..n: for j in 1..n', 'How many times runs the body?'] },
  { id: 'electricity', name: 'Electricity', level: 'Engineering', statement: 'R1 = 4 Ω and R2 = 6 Ω in series, U = 20 V. Current?', lines: ['R = R1 + R2', 'I = U / R'] },
  { id: 'statistics', name: 'Statistics', level: 'University', statement: 'Mean of 4, 8, 15, 16, 23, 42', lines: ['x̄ = Σxᵢ / n', 'Σxᵢ = ?'] },
  { id: 'calculus', name: 'Calculus', level: 'University', statement: 'Derivative of x³ sin x', lines: ["(uv)' = u'v + uv'", 'u = x³, v = sin x'] },
  { id: 'economics', name: 'Economics', level: 'High school', statement: 'Price goes from 50 to 60. Percentage change?', lines: ['Δ% = (new − old) / old', '(60 − 50) / 50'] },
  { id: 'proofs', name: 'Proofs', level: 'University', statement: 'Prove Σ i = n(n+1)/2', lines: ['Base case: n = 1', 'Assume it for n, show n + 1'] },
];

const N = SUBJECTS.length;
const AUTO_MS = 5000;
const CURVE_MS = 800;
/** The offset of subject i from the active position, wrapped into [-N/2, N/2). */
export const offsetOf = (i: number, pos: number) => ((((i - pos) % N) + N + N / 2) % N) - N / 2;
export const indexOf = (pos: number) => ((pos % N) + N) % N;
const OPACITY = [1, 0.55, 0.25];

function W({ text, delay, tutor }: { text: string; delay: number; tutor?: boolean }) {
  const style = { animationDelay: `${delay}s` } as CSSProperties;
  return (
    <div className={cx('lp-paper__row', tutor ? 'lp-paper__row--tutor' : 'lp-paper__row--big')}>
      <span className="lp-w">
        <span className="lp-w__text" style={style}>
          {text}
        </span>
        <svg className="lp-w__pen" viewBox="0 0 24 24" style={style} aria-hidden>
          <path d="M3 21l4-1 11-11-3-3L4 17z" style={{ fill: 'var(--pen-ink)' }} />
          <path d="M14 6l3 3" style={{ stroke: 'var(--pen-line)' }} strokeWidth="1.2" />
        </svg>
      </span>
    </div>
  );
}

function usePhone() {
  const q = '(max-width: 759px)';
  const [m, setM] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

export function SubjectDial({ start = 1 }: { start?: number }) {
  const phone = usePhone();
  const reduced = prefersReducedMotion();
  const [pos, setPos] = useState(start);
  const active = indexOf(pos);
  const [shown, setShown] = useState(active);
  const [paused, setPaused] = useState({ hover: false, focus: false, off: true });
  const root = useRef<HTMLDivElement>(null);
  const dial = useRef<HTMLDivElement>(null);
  const exCard = useRef<HTMLDivElement>(null);
  const bdCard = useRef<HTMLDivElement>(null);
  const [curves, setCurves] = useState<{ w: number; h: number; d: [string, string] } | null>(null);
  const wheelW = curves?.w ?? 390;

  const step = useCallback((by: number) => setPos((p) => p + by), []);
  const goTo = useCallback((i: number) => setPos((p) => p + offsetOf(i, p)), []);

  // The cards change once the curves have drawn (at once with reduced motion).
  useEffect(() => {
    if (reduced) return setShown(active);
    const t = setTimeout(() => setShown(active), CURVE_MS);
    return () => clearTimeout(t);
  }, [active, reduced]);

  // Turns by itself every 5 s, unless hovered, focused, off screen, or reduced motion.
  const still = paused.hover || paused.focus || paused.off || reduced;
  useEffect(() => {
    if (still) return;
    const t = setInterval(() => step(1), AUTO_MS);
    return () => clearInterval(t);
  }, [still, step]);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setPaused((p) => ({ ...p, off: !e.isIntersecting })), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Mouse wheel over the dial: one step per notch, debounced so a trackpad flick is one step.
  useEffect(() => {
    const el = dial.current;
    if (!el) return;
    let last = 0;
    const on = (e: WheelEvent) => {
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!d) return;
      e.preventDefault();
      const now = performance.now();
      if (now - last < 380) return;
      last = now;
      step(d > 0 ? 1 : -1);
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, [step]);

  // Drag up or down (left or right on phones), or swipe: one step every 44 px.
  const drag = useRef<{ at: number; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (e.button > 0) return;
    drag.current = { at: phone ? e.clientX : e.clientY, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const v = phone ? e.clientX : e.clientY;
    if (Math.abs(v - d.at) > 6 && !d.moved) {
      d.moved = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (Math.abs(v - d.at) >= 44) {
      step(v < d.at ? 1 : -1);
      d.at = v;
    }
  };
  const onUp = () => {
    setTimeout(() => (drag.current = null), 0);
  };

  // The two curves, from the active subject to each card (measured, redrawn on resize).
  useLayoutEffect(() => {
    const measure = () => {
      const r = root.current?.getBoundingClientRect();
      const a = root.current?.querySelector('.dial__opt.is-active .dial__name')?.getBoundingClientRect();
      const ex = exCard.current?.getBoundingClientRect();
      const bd = bdCard.current?.getBoundingClientRect();
      if (!r || !a || !ex || !bd) return;
      const X = (x: number) => Math.round(x - r.left);
      const Y = (y: number) => Math.round(y - r.top);
      if (phone) {
        const o = root.current?.querySelector('.dial__opt.is-active')?.getBoundingClientRect() ?? a;
        const x0 = X(a.left + a.width / 2);
        const y0 = Y(o.bottom + 6);
        const ex1 = { x: X(ex.left + ex.width / 2), y: Y(ex.top) };
        const gx = X(ex.left) - 8;
        const bd1 = { x: X(bd.left + 28), y: Y(bd.top) };
        setCurves({
          w: r.width,
          h: r.height,
          d: [
            `M${x0} ${y0} C${x0} ${y0 + 24} ${ex1.x} ${ex1.y - 24} ${ex1.x} ${ex1.y}`,
            `M${x0} ${y0} C${x0} ${y0 + 20} ${gx} ${y0 + 10} ${gx} ${ex1.y + 10} L${gx} ${bd1.y - 24} C${gx} ${bd1.y - 6} ${bd1.x - 16} ${bd1.y - 10} ${bd1.x} ${bd1.y}`,
          ],
        });
      } else {
        const x0 = X(a.right + 14);
        const y0 = Y(a.top + a.height / 2);
        const t = (c: DOMRect) => ({ x: X(c.left), y: Y(c.top + Math.min(54, c.height / 2)) });
        const e1 = t(ex);
        const b1 = t(bd);
        const mid = (x0 + e1.x) / 2;
        setCurves({
          w: r.width,
          h: r.height,
          d: [`M${x0} ${y0} C${mid} ${y0} ${mid} ${e1.y} ${e1.x} ${e1.y}`, `M${x0} ${y0} C${mid} ${y0} ${mid} ${b1.y} ${b1.x} ${b1.y}`],
        });
      }
    };
    measure();
    // After the dial's own turn (0.6 s) the active label has its final size.
    const t = setTimeout(measure, 650);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && root.current) ro.observe(root.current);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(t);
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [phone, active, shown]);

  const s = SUBJECTS[shown];
  const t0 = s.figure && !reduced ? figureTiming(s.figure).total / 1000 + 0.6 : 0.6;
  const cur = SUBJECTS[active];

  return (
    <div
      ref={root}
      className={cx('dial', phone ? 'dial--h' : 'dial--v', reduced && 'dial--still')}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setPaused((p) => ({ ...p, hover: true }))}
      onPointerLeave={() => setPaused((p) => ({ ...p, hover: false }))}
      onFocus={() => setPaused((p) => ({ ...p, focus: true }))}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setPaused((p) => ({ ...p, focus: false }))}
      data-testid="subject-dial"
      data-active={cur.id}
    >
      <div className="dial__wheel">
        <button type="button" className="dial__step dial__step--prev" aria-label="Previous subject" onClick={() => step(-1)} data-testid="dial-prev">
          {phone ? <ChevronLeft size={16} aria-hidden /> : <ChevronUp size={16} aria-hidden />}
        </button>
        <div
          ref={dial}
          className="dial__track"
          role="listbox"
          aria-label="Subjects"
          aria-activedescendant={`dial-opt-${cur.id}`}
          tabIndex={0}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
            if (by) {
              e.preventDefault();
              step(by);
            } else if (e.key === 'Home') {
              e.preventDefault();
              goTo(0);
            } else if (e.key === 'End') {
              e.preventDefault();
              goTo(N - 1);
            }
          }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          data-testid="dial-track"
        >
          {/* The half dial: the right half of a circle (desktop), the lower arc of one (phones). */}
          <svg className="dial__arc" aria-hidden>
            <path className="dial__ring" d={phone ? `M${wheelW / 2 - 330} -250 A330 330 0 0 0 ${wheelW / 2 + 330} -250` : 'M0 60 A170 170 0 0 1 0 400'} />
          </svg>
          {SUBJECTS.map((x, i) => {
            const off = offsetOf(i, pos);
            const far = Math.abs(off);
            return (
              <div
                key={x.id}
                id={`dial-opt-${x.id}`}
                role="option"
                aria-selected={off === 0}
                className={cx('dial__opt', off === 0 && 'is-active', far > 2 && 'is-away')}
                style={{ '--off': off, opacity: OPACITY[far] ?? 0 } as CSSProperties}
                onClick={() => !drag.current?.moved && goTo(i)}
                data-testid={`dial-${x.id}`}
              >
                <span className="dial__dot" aria-hidden />
                <span className="dial__name">{x.name}</span>
                <span className="dial__level">{x.level}</span>
              </div>
            );
          })}
        </div>
        <button type="button" className="dial__step dial__step--next" aria-label="Next subject" onClick={() => step(1)} data-testid="dial-next">
          {phone ? <ChevronRight size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
        </button>
        <p className="sr-only" aria-live="polite" data-testid="dial-live">
          {cur.name}, {cur.level}
        </p>
      </div>

      {curves && (
        <svg className="dial__curves" width={curves.w} height={curves.h} viewBox={`0 0 ${curves.w} ${curves.h}`} aria-hidden>
          {curves.d.map((d, k) => (
            <path key={`${pos}:${k}`} d={d} pathLength={1} className="dial__curve" style={{ animationDelay: `${k * 0.08}s` }} />
          ))}
        </svg>
      )}

      <div className="dial__cards">
        <div ref={exCard} className="dial__card dial__card--ex" data-testid="dial-exercise">
          <div className="dial__kicker">Exercise</div>
          <div key={`s${shown}`} className="dial__fade">
            <div className="dial__meta">
              {s.level} · {s.name}
            </div>
            <p className="dial__statement" translate="no">
              {s.statement}
            </p>
          </div>
        </div>
        <div ref={bdCard} className="dial__card dial__card--board">
          <div className="dial__kicker">Board</div>
          <div key={`b${shown}`} className="lp-paper lp-paper--level dial__paper" data-testid="dial-board" translate="no">
            {s.figure && <FigureView figure={s.figure} animate={!reduced} />}
            <W text={s.lines[0]} delay={t0} />
            <W text={s.lines[1]} delay={t0 + 1.7} tutor />
          </div>
        </div>
      </div>
    </div>
  );
}
