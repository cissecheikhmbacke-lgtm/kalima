/*
  InkLayer.tsx: the student's free ink on the notebook page (Journée Notebook, N1 and N6).

  An SVG laid over the whole paper, in page pixels. With the Pen the student writes anywhere
  on the sheet: on the rules, in the margin, next to the tutor's lines. Strokes are vectors
  (points, colour, width, tool, time), saved with the page.

  Fast ink: the stroke being drawn is never React state. Pointer moves (with
  getCoalescedEvents, so a quick pen keeps every sample) append points to a ref and set the
  `d` of one live <path> directly; the stroke is committed once, on pointerup.

  Palm rejection: once a real pen (pointerType "pen") has been used, touches stop drawing
  and scroll the page instead.

  What else sits here, over the ink: the number of each handwritten line in the margin, the
  tutor's marks on it after a check, and the "Type what you wrote" field under it.
*/
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import type { InkColor, InkStroke } from '../../data/db';
import type { Annotation } from '../Sheet';
import { Mark, MarkNote } from '../Sheet';
import { toPath } from './ink';
import { ROW, boxOf, type Band } from './notebook';
import { cutStrokes, inLasso, isScribble, straighten, strokesUnder, type P } from './gestures';
import { randomId } from '../../data/remote';
import { useReducedMotion } from '../sheetPrefs';

export type InkTool = 'pen' | 'highlighter' | 'erase' | 'lasso' | 'type';
export type EraseMode = 'stroke' | 'precise';
export type PenStyle = { color: InkColor; width: number };

/** Theme tokens for each ink colour (tokens.css defines them for light and dark). */
export const INK_VAR: Record<InkColor, string> = {
  ink: 'var(--student-ink)',
  blue: 'var(--ink-blue)',
  red: 'var(--ink-red)',
  yellow: 'var(--hl-yellow)',
  green: 'var(--hl-green)',
  sky: 'var(--hl-sky)',
};

type Props = {
  rows: number;
  strokes: InkStroke[];
  tool: InkTool;
  pen: PenStyle;
  highlighter: PenStyle;
  eraseMode: EraseMode;
  eraseHighlighterOnly: boolean;
  /** Scribble to erase and hold to straighten (flags, see features.ts). */
  scribble: boolean;
  straightenOn: boolean;
  onStrokes: (next: InkStroke[]) => void;
  /** The eraser touched one of the student's typed rows (not ink). */
  onEraseRow: (rowId: string) => void;
  bands: { band: Band; num: number; marks: Annotation[]; below?: ReactNode }[];
  selection: string[];
  onSelect: (ids: string[]) => void;
  /** Children drawn over the ink (the lasso bar). */
  children?: ReactNode;
};

const ERASER_R = 9;

export function InkLayer(p: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const live = useRef<SVGPathElement>(null);
  const cur = useRef<{ pts: P[]; id: number; tool: InkTool; hold?: number; last: number } | null>(null);
  const penSeen = useRef(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [fading, setFading] = useState<string[]>([]);
  const [lassoPath, setLassoPath] = useState<string>('');
  const reduced = useReducedMotion();
  const drawing = p.tool !== 'type';

  // Hold-to-straighten timer and scribble fade clean up with the component.
  useEffect(() => () => window.clearTimeout(cur.current?.hold), []);

  const toPage = (e: { clientX: number; clientY: number }): P => {
    const el = svg.current!;
    const m = el.getScreenCTM();
    if (!m) return [0, 0];
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10];
  };

  const styleFor = (tool: InkTool) => (tool === 'highlighter' ? p.highlighter : p.pen);

  const setLive = (pts: P[], tool: InkTool) => {
    const el = live.current;
    if (!el) return;
    if (tool === 'lasso') {
      el.setAttribute('d', pts.length ? `M${pts.map((q) => q.join(' ')).join('L')}` : '');
      return;
    }
    el.setAttribute('d', pts.length ? toPath(pts) : '');
  };

  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drawing || e.button > 0) return;
    if (e.pointerType === 'pen') penSeen.current = true;
    if (e.pointerType === 'touch' && penSeen.current) return; // palm rejection: touch scrolls
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toPage(e);
    if (p.tool === 'lasso' && p.selection.length) p.onSelect([]);
    cur.current = { pts: [pt], id: e.pointerId, tool: p.tool, last: performance.now() };
    const el = live.current;
    if (el) {
      const st = styleFor(p.tool);
      el.setAttribute('class', `ink-live ink-live--${p.tool}`);
      el.style.stroke = p.tool === 'lasso' || p.tool === 'erase' ? '' : INK_VAR[st.color];
      el.style.strokeWidth = p.tool === 'lasso' || p.tool === 'erase' ? '' : String(st.width);
    }
    if (p.tool === 'erase') eraseAt([pt]);
    else setLive([pt], p.tool);
  };

  const eraseAt = (path: P[]) => {
    if (p.eraseMode !== 'stroke') return;
    const ids = strokesUnder(p.strokes, path, ERASER_R, p.eraseHighlighterOnly ? (s) => s.tool === 'highlighter' : undefined);
    const fresh = ids.filter((id) => !hidden.includes(id));
    if (fresh.length) setHidden((h) => [...h, ...fresh]);
  };

  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const c = cur.current;
    if (!c || c.id !== e.pointerId) return;
    const evs = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    const pts = (evs.length ? evs : [e.nativeEvent]).map(toPage);
    const before = c.pts.length;
    for (const q of pts) {
      const l = c.pts[c.pts.length - 1];
      if (Math.abs(q[0] - l[0]) + Math.abs(q[1] - l[1]) >= 0.8) c.pts.push(q);
    }
    if (c.tool === 'erase') {
      eraseAt(pts);
      return;
    }
    setLive(c.pts, c.tool);
    // Hold to straighten: the pointer stays still for 600 ms at the end of a shape.
    if (p.straightenOn && c.tool === 'pen' && c.pts.length > before) {
      window.clearTimeout(c.hold);
      c.hold = window.setTimeout(() => {
        const sh = straighten(c.pts);
        if (sh && cur.current === c) {
          c.pts = sh.pts;
          c.tool = 'pen';
          live.current?.setAttribute('d', sh.kind === 'ellipse' || sh.kind === 'polygon' ? `M${sh.pts.map((q) => q.join(' ')).join('L')}` : `M${sh.pts[0].join(' ')}L${sh.pts[1].join(' ')}`);
          (c as { snapped?: boolean }).snapped = true;
        }
      }, 600);
    }
  };

  const up = (e: RPointerEvent<SVGSVGElement>) => {
    const c = cur.current;
    if (!c || c.id !== e.pointerId) return;
    window.clearTimeout(c.hold);
    cur.current = null;
    setLive([], c.tool);
    if (c.tool === 'erase') {
      if (p.eraseMode === 'precise') {
        const only = p.eraseHighlighterOnly ? (s: InkStroke) => s.tool === 'highlighter' : undefined;
        const next = cutStrokes(p.strokes, c.pts, ERASER_R, () => randomId('k-'), only);
        if (next.length !== p.strokes.length || next.some((s, i) => s !== p.strokes[i])) p.onStrokes(next);
      } else if (hidden.length) {
        p.onStrokes(p.strokes.filter((s) => !hidden.includes(s.id)));
      }
      setHidden([]);
      // Nothing inked under the eraser: maybe one of the student's typed rows.
      if (!hidden.length && c.pts.length < 4) {
        const rowEl = rowUnder(svg.current, e.clientX, e.clientY);
        if (rowEl) p.onEraseRow(rowEl);
      }
      return;
    }
    if (c.tool === 'lasso') {
      p.onSelect(inLasso(p.strokes.filter((s) => !hidden.includes(s.id)), c.pts));
      setLassoPath('');
      return;
    }
    if (c.pts.length === 0) return;
    // Scribble to erase: a quick zig-zag over existing ink removes what it covers.
    if (p.scribble && c.tool === 'pen' && !(c as { snapped?: boolean }).snapped && isScribble(c.pts)) {
      const ids = strokesUnder(p.strokes, c.pts, 2, (s) => s.tool === 'pen');
      if (ids.length) {
        if (reduced) p.onStrokes(p.strokes.filter((s) => !ids.includes(s.id)));
        else {
          setFading(ids);
          window.setTimeout(() => {
            setFading([]);
            p.onStrokes(p.strokes.filter((s) => !ids.includes(s.id)));
          }, 220);
        }
        return;
      }
    }
    const st = styleFor(c.tool);
    const stroke: InkStroke = { id: randomId('k-'), pts: c.pts, color: st.color, width: st.width, tool: c.tool === 'highlighter' ? 'highlighter' : 'pen', ts: Date.now() };
    p.onStrokes([...p.strokes, stroke]);
  };

  void lassoPath;
  const shown = p.strokes.filter((s) => !hidden.includes(s.id));
  const sel = new Set(p.selection);
  const H = p.rows * ROW;

  return (
    <div className={`ink ${drawing ? 'is-drawing' : ''} ink--${p.tool}`} style={{ height: H }}>
      <svg
        ref={svg}
        className="ink__svg"
        width="100%"
        height={H}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        role="img"
        aria-label={`Your handwriting on this page: ${p.bands.length} line${p.bands.length === 1 ? '' : 's'}`}
        data-testid="ink-layer"
        style={{ touchAction: drawing && !penSeen.current ? 'none' : 'pan-x pan-y' } as CSSProperties}
      >
        <g className="ink__hl">
          {shown
            .filter((s) => s.tool === 'highlighter')
            .map((s) => (
              <path key={s.id} d={toPath(s.pts)} style={{ stroke: INK_VAR[s.color], strokeWidth: s.width }} className={sel.has(s.id) ? 'is-selected' : undefined} data-id={s.id} />
            ))}
        </g>
        <g className="ink__pen">
          {shown
            .filter((s) => s.tool === 'pen')
            .map((s) => (
              <path
                key={s.id}
                d={toPath(s.pts)}
                style={{ stroke: INK_VAR[s.color], strokeWidth: s.width }}
                className={[sel.has(s.id) && 'is-selected', fading.includes(s.id) && 'is-fading'].filter(Boolean).join(' ') || undefined}
                data-id={s.id}
              />
            ))}
        </g>
        <path ref={live} className="ink-live" d="" />
      </svg>
      {p.bands.map(({ band, num, marks, below }) => (
        <BandMarks key={band.id} band={band} num={num} marks={marks} below={below} />
      ))}
      {p.children}
    </div>
  );
}

/** The student's typed row under a point, for the eraser (rows carry data-row-id). */
function rowUnder(svg: SVGSVGElement | null, x: number, y: number): string | null {
  if (!svg || typeof document.elementsFromPoint !== 'function') return null;
  for (const el of document.elementsFromPoint(x, y)) {
    const row = (el as HTMLElement).closest?.('[data-row-id]');
    if (row) return row.getAttribute('data-row-id');
  }
  return null;
}

/** Number, marks and the "type what you wrote" field of one handwritten line. */
function BandMarks({ band, num, marks, below }: { band: Band; num: number; marks: Annotation[]; below?: ReactNode }) {
  const ruleY = (band.band + 1) * ROW;
  const box: CSSProperties = { left: band.left, top: ruleY - ROW, width: Math.max(10, band.right - band.left), height: ROW };
  const notes = marks.filter((a) => a.mark !== 'gap');
  const gap = marks.find((a) => a.mark === 'gap');
  return (
    <>
      <span className="ink__num" style={{ top: ruleY - 15 }} aria-hidden>
        {num}
      </span>
      {notes.length > 0 && (
        <div className="ink__marks" style={box} aria-label={`Kalima on line ${num}: ${notes.map((a) => a.note || a.mark).join(', ')}`}>
          <span className="sheet__ink ink__markbox">
            {notes.map((a, j) => (a.mark === 'circle' && a.note ? null : <Mark key={j} mark={a.mark} delay={0} done />))}
          </span>
          {notes.map((a, j) => (a.note ? <MarkNote key={j} a={a} delay={0} done /> : null))}
        </div>
      )}
      {gap && (
        <div className="ink__gap" style={{ top: ruleY, left: 26 }}>
          {gap.note || 'a step is missing here'}
        </div>
      )}
      {below && (
        <div className="ink__below" style={{ top: ruleY + 2 }}>
          {below}
        </div>
      )}
    </>
  );
}

/** Bounding box of a selection, for the lasso bar and its handles. */
export function selectionBox(strokes: InkStroke[], ids: string[]) {
  const sel = strokes.filter((s) => ids.includes(s.id));
  return sel.length ? boxOf(sel.flatMap((s) => s.pts)) : null;
}
