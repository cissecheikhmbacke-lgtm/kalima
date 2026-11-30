/*
  Lasso.tsx: what the lasso selected, and what can be done with it (Journée Notebook, N6).

  A dashed box around the selected ink, a corner handle to resize it, and a small bar above:
  Move (drag the box), Colour, Duplicate, Tidy, Delete. Only the student's strokes can be
  selected: the tutor's lines are not ink, so the lasso never takes them. A tap outside
  deselects (InkLayer clears the selection when a new lasso starts).

  Moving and resizing preview through `onPreview` (a re-render per pointer move is fine here:
  it is a handful of strokes, not live ink) and commit once on pointerup.
*/
import { useRef, useState, type PointerEvent } from 'react';
import { Copy, Move, Sparkles, Trash2 } from 'lucide-react';
import type { InkColor, InkStroke } from '../../data/db';
import { boxOf } from './notebook';
import { moveStrokes, scaleStrokes, tidy } from './gestures';
import { INK_VAR } from './InkLayer';
import { randomId } from '../../data/remote';

type Props = {
  strokes: InkStroke[];
  ids: string[];
  zoom: number;
  onPreview: (next: InkStroke[] | null) => void;
  onCommit: (next: InkStroke[], select?: string[]) => void;
};

const COLORS: InkColor[] = ['ink', 'blue', 'red'];

export function LassoSelection({ strokes, ids, zoom, onPreview, onCommit }: Props) {
  const set = new Set(ids);
  const sel = strokes.filter((s) => set.has(s.id));
  const drag = useRef<{ x: number; y: number; mode: 'move' | 'size'; w: number } | null>(null);
  const last = useRef<InkStroke[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!sel.length) return null;
  const b = boxOf(sel.flatMap((s) => s.pts));
  const pad = 8;
  const box = { left: b.left - pad, top: b.top - pad, width: b.right - b.left + pad * 2, height: b.bottom - b.top + pad * 2 };

  const down = (mode: 'move' | 'size') => (e: PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, mode, w: Math.max(10, b.right - b.left) };
    setBusy(true);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / zoom;
    const dy = (e.clientY - d.y) / zoom;
    const next = d.mode === 'move' ? moveStrokes(strokes, set, dx, dy) : scaleStrokes(strokes, set, Math.max(0.3, Math.min(4, (d.w + dx) / d.w)));
    last.current = next;
    onPreview(next);
  };
  const up = () => {
    drag.current = null;
    setBusy(false);
    const next = last.current;
    last.current = null;
    onPreview(null);
    if (next) onCommit(next, ids);
  };

  const duplicate = () => {
    const copies = sel.map((s) => ({ ...s, id: randomId('k-'), ts: Date.now(), pts: s.pts.map(([x, y]) => [x + 16, y + 16] as [number, number]) }));
    onCommit([...strokes, ...copies], copies.map((c) => c.id));
  };

  return (
    <>
      <div
        className={`lasso-box ${busy ? 'is-busy' : ''}`}
        style={box}
        onPointerDown={down('move')}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        title="Drag to move"
        data-testid="lasso-box"
      >
        <span
          className="lasso-box__handle"
          onPointerDown={down('size')}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          title="Drag to resize"
          aria-hidden
          data-testid="lasso-resize"
        />
      </div>
      {!busy && (
        <div className="lasso-bar" role="toolbar" aria-label="Selection" style={{ left: Math.max(0, box.left), top: Math.max(0, box.top - 44) }} data-testid="lasso-bar">
          <span className="lasso-bar__hint" title="Drag the box to move it">
            <Move size={14} aria-hidden /> Move
          </span>
          <span className="lasso-bar__sep" />
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="lasso-bar__color"
              aria-label={`Colour: ${c === 'ink' ? 'ink' : c}`}
              title={c === 'ink' ? 'Ink' : c === 'blue' ? 'Blue' : 'Red'}
              onClick={() => onCommit(strokes.map((s) => (set.has(s.id) && s.tool === 'pen' ? { ...s, color: c } : s)), ids)}
            >
              <span style={{ background: INK_VAR[c] }} />
            </button>
          ))}
          <span className="lasso-bar__sep" />
          <button type="button" className="lasso-bar__btn" onClick={duplicate} title="Duplicate" aria-label="Duplicate" data-testid="lasso-duplicate">
            <Copy size={15} aria-hidden />
          </button>
          <button type="button" className="lasso-bar__btn lasso-bar__btn--text" onClick={() => onCommit(tidy(strokes, set), ids)} title="Put the handwriting back on its rules" data-testid="lasso-tidy">
            <Sparkles size={15} aria-hidden /> Tidy
          </button>
          <button type="button" className="lasso-bar__btn is-danger" onClick={() => onCommit(strokes.filter((s) => !set.has(s.id)), [])} title="Delete" aria-label="Delete" data-testid="lasso-delete">
            <Trash2 size={15} aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
