/*
  WritingTray.tsx: where the student writes their own steps, under the sheet (design
  section 4, screens/workspace-handwriting-tray.png).

  Collapsed (74 px): a text field "Type a step", a pen button and "Write". What is typed is
  prettified (^2 → ², sqrt(x) → √x, -> → →, * → ×, " - " → " − ") and written on the sheet.

  Drag the grip up (or pick the Pen tool, or press the pen button) and the tray opens into a
  handwriting pad on the same paper as the sheet. It takes any pointer: mouse, finger or
  stylus (touch-action: none and pointer capture, so the page does not scroll while writing).
  Strokes are smoothed into quadratic curves. "Add to board" crops them and adds them as the
  student's next line; "Clear" empties the pad. With the Eraser tool, a tap removes a stroke.

  The grip is a separator: ArrowUp / ArrowDown change the height by 60 px. Above 150 px the
  tray counts as open; it opens at 300 px by default and stops at 460 px.
*/
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { PencilLine } from 'lucide-react';
import { useSheetPrefs } from '../sheetPrefs';
import { cropInk, prettyMath, toPath, type InkLine, type Pt, type Stroke } from './ink';
import type { Tool } from './Board';

export const TRAY_CLOSED = 74;
export const TRAY_OPEN = 300;
export const TRAY_MAX = 460;
const OPEN_AT = 150;

type Props = {
  height: number;
  onHeight: (h: number) => void;
  tool: Tool;
  onTool: (t: Tool) => void;
  placeholder: string;
  onWrite: (text: string) => void;
  onAddInk: (ink: InkLine) => void;
};

export function WritingTray({ height, onHeight, tool, onTool, placeholder, onWrite, onAddInk }: Props) {
  const { paper } = useSheetPrefs();
  const [draft, setDraft] = useState('');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ y: number; h: number } | null>(null);
  const raf = useRef(0);
  const cur = useRef<Pt[] | null>(null);
  const live = useRef<SVGPathElement>(null);
  const open = height >= OPEN_AT;

  const setH = (h: number) => onHeight(Math.max(TRAY_CLOSED, Math.min(TRAY_MAX, Math.round(h))));

  // ---------- grip ----------
  const gripDown = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, h: height };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const gripMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const h = d.h + (d.y - e.clientY);
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => setH(h));
  };
  const gripUp = () => {
    drag.current = null;
    setDragging(false);
  };
  const gripKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setH(height + 60);
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setH(height - 60);
    }
  };

  // ---------- pad ----------
  const point = (e: PointerEvent<SVGSVGElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.round(e.clientX - r.left), Math.round(e.clientY - r.top)];
  };
  const padDown = (e: PointerEvent<SVGSVGElement>) => {
    if (tool === 'erase') return;
    cur.current = [point(e)];
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const padMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!cur.current) return;
    cur.current.push(point(e));
    live.current?.setAttribute('d', toPath(cur.current));
  };
  const padUp = () => {
    const pts = cur.current;
    cur.current = null;
    live.current?.setAttribute('d', '');
    if (pts) setStrokes((s) => [...s, { d: toPath(pts), pts }]);
  };
  const addInk = () => {
    const ink = cropInk(strokes);
    if (!ink) return;
    onAddInk(ink);
    setStrokes([]);
  };

  const write = () => {
    const t = prettyMath(draft.trim());
    if (!t) return;
    onWrite(t);
    setDraft('');
  };

  return (
    <div className={`tray ${open ? 'tray--open' : ''} ${dragging ? 'is-dragging' : ''}`} style={{ height, flexBasis: height }} data-testid="tray">
      <div
        className="tray__grip"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Drag up for more room to write by hand"
        aria-valuemin={TRAY_CLOSED}
        aria-valuemax={TRAY_MAX}
        aria-valuenow={height}
        title="Drag up to write by hand"
        tabIndex={0}
        onPointerDown={gripDown}
        onPointerMove={gripMove}
        onPointerUp={gripUp}
        onPointerCancel={gripUp}
        onKeyDown={gripKey}
        data-testid="tray-grip"
      >
        <span />
      </div>
      {open ? (
        <div className="tray__pad-wrap">
          <svg
            className={`tray__pad paper--${paper} ${tool === 'erase' ? 'is-erasing' : ''}`}
            onPointerDown={padDown}
            onPointerMove={padMove}
            onPointerUp={padUp}
            onPointerCancel={padUp}
            role="img"
            aria-label="Handwriting area"
            data-testid="hand-pad"
          >
            {strokes.map((k, i) => (
              <path
                key={i}
                d={k.d}
                onClick={() => tool === 'erase' && setStrokes((s) => s.filter((_, j) => j !== i))}
              />
            ))}
            <path ref={live} d="" />
          </svg>
          <div className="tray__actions">
            <span className="tray__note">{tool === 'erase' ? 'Tap a stroke to erase it.' : 'Write with a stylus, your finger or the mouse.'}</span>
            <button type="button" className="btn-sm btn-sm--outlined" onClick={() => setStrokes([])} disabled={!strokes.length}>
              Clear
            </button>
            <button type="button" className="btn-sm btn-sm--night" onClick={addInk} disabled={!strokes.length} data-testid="add-ink">
              Add to board
            </button>
          </div>
        </div>
      ) : (
        <form
          className="tray__type"
          onSubmit={(e) => {
            e.preventDefault();
            write();
          }}
        >
          <label htmlFor="board-step" className="sr-only">
            Type a step
          </label>
          <input
            id="board-step"
            className="tray__input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            data-testid="step-input"
          />
          <button
            type="button"
            className="tray__penbtn"
            aria-label="Write by hand"
            title="Write by hand"
            onClick={() => {
              onTool('pen');
              onHeight(TRAY_OPEN);
            }}
            data-testid="open-pad"
          >
            <PencilLine size={17} aria-hidden />
          </button>
          <button type="submit" className="tray__write" disabled={!draft.trim()} data-testid="write-step">
            Write
          </button>
        </form>
      )}
    </div>
  );
}
