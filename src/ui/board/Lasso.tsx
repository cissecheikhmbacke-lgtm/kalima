/*
  Lasso.tsx: what the lasso selected, and what can be done with it (Journée Notebook, N6).

  A dashed box around the selected ink, a corner handle to resize it, and a small bar above:
  Move (drag the box), Colour, Duplicate, Tidy, Delete. Only the student's strokes can be
  selected: the tutor's lines are not ink, so the lasso never takes them. A tap outside
  deselects (InkLayer clears the selection when a new lasso starts).

  Moving and resizing preview through `onPreview` (a re-render per pointer move is fine here:
  it is a handful of strokes, not live ink) and commit once on pointerup.
*/
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Copy, Move, Send, Sparkles, Trash2, X } from 'lucide-react';
import type { InkColor, InkStroke, SheetNote } from '../../data/db';
import { ROW, boxOf } from './notebook';
import { NOTE_W } from './askSheet';
import type { AskResult } from './Board';
import { moveStrokes, scaleStrokes, tidy } from './gestures';
import { INK_VAR } from './InkLayer';
import { randomId } from '../../data/remote';

type Props = {
  strokes: InkStroke[];
  ids: string[];
  zoom: number;
  onPreview: (next: InkStroke[] | null) => void;
  onCommit: (next: InkStroke[], select?: string[]) => void;
  /** "Ask Kalima" about the selection (A7). `pageW` is the width of the page, for the reply. */
  onAsk?: (question: string, typed: string | undefined, pageW: number) => Promise<AskResult>;
};

const COLORS: InkColor[] = ['ink', 'blue', 'red'];

export function LassoSelection({ strokes, ids, zoom, onPreview, onCommit, onAsk }: Props) {
  const [ask, setAsk] = useState<{ q: string; typed: string; needText: boolean; busy: boolean; error?: string } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const toolRef = useRef<HTMLDivElement>(null);
  // Keep the bar and the question field inside the page on narrow boards (phones).
  useLayoutEffect(() => {
    for (const el of [toolRef.current, barRef.current]) {
      const page = el?.offsetParent as HTMLElement | null;
      if (!el || !page) continue;
      // Too wide for the page: the bar drops its "Move" hint.
      if (el === toolRef.current) {
        el.classList.remove('is-tight');
        if (el.offsetWidth > page.clientWidth - 4) el.classList.add('is-tight');
      }
      el.style.left = `${Math.max(0, Math.min(parseFloat(el.dataset.left ?? '0'), page.clientWidth - el.offsetWidth - 4))}px`;
    }
  });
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
        <div ref={toolRef} className="lasso-bar" role="toolbar" aria-label="Selection" data-left={box.left} style={{ left: Math.max(0, box.left), top: Math.max(0, box.top - 44) }} data-testid="lasso-bar">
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
          {onAsk && (
            <>
              <span className="lasso-bar__sep" />
              <button
                type="button"
                className="lasso-bar__btn lasso-bar__btn--text lasso-bar__btn--ask"
                aria-expanded={Boolean(ask)}
                onClick={() => setAsk((a) => (a ? null : { q: '', typed: '', needText: false, busy: false }))}
                data-testid="lasso-ask"
              >
                <Sparkles size={15} aria-hidden /> Ask Kalima
              </button>
            </>
          )}
        </div>
      )}
      {!busy && ask && onAsk && (
        <form
          ref={barRef as never}
          className="lasso-ask"
          data-left={box.left}
          style={{ left: Math.max(0, box.left), top: box.top + box.height + 8 }}
          onPointerDown={(e) => e.stopPropagation()}
          onSubmit={async (e) => {
            e.preventDefault();
            if (ask.busy || (ask.needText && !ask.typed.trim())) return;
            setAsk({ ...ask, busy: true, error: undefined });
            const pageW = (e.currentTarget.closest('.ink') as HTMLElement | null)?.clientWidth ?? 600;
            const r = await onAsk(ask.q.trim(), ask.needText ? ask.typed.trim() : undefined, pageW);
            if (r.ok) setAsk(null);
            else setAsk((a) => a && { ...a, busy: false, needText: a.needText || Boolean(r.needText), error: r.error });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setAsk(null);
            }
          }}
          data-testid="lasso-ask-form"
        >
          {ask.needText && (
            <label className="lasso-ask__field">
              <span>Type what you circled</span>
              <input autoFocus value={ask.typed} onChange={(e) => setAsk({ ...ask, typed: e.target.value })} placeholder="e.g. 2x + 3 = 11" data-testid="lasso-ask-typed" />
            </label>
          )}
          <label className="lasso-ask__field">
            <span className="sr-only">Your question</span>
            <input
              autoFocus={!ask.needText}
              value={ask.q}
              maxLength={160}
              onChange={(e) => setAsk({ ...ask, q: e.target.value })}
              placeholder="What do you want to know?"
              data-testid="lasso-ask-q"
            />
          </label>
          <div className="lasso-ask__row">
            {ask.error && <span className="lasso-ask__err">{ask.error}</span>}
            <button type="button" className="lasso-bar__btn" aria-label="Cancel" onClick={() => setAsk(null)}>
              <X size={14} aria-hidden />
            </button>
            <button type="submit" className="lasso-ask__go" disabled={ask.busy} data-testid="lasso-ask-send">
              <Send size={14} aria-hidden /> {ask.busy ? 'Asking…' : 'Ask'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

/**
 * Kalima's reply on the sheet (A7): blue handwriting on the rules from `row`, and a thin
 * bracket from the circled part to the reply. It writes itself line by line when new.
 */
export function SheetNoteView({ note, animate }: { note: SheetNote; animate: boolean }) {
  const top = note.row * ROW;
  const b = note.box;
  const mid = top + ROW * 0.62;
  // The bracket's stem stays left of both the circled part and the reply (phones put the reply further left).
  const vx = Math.max(2, Math.min(b.left - 12, note.x - 8));
  // The bracket: along the left of the circled part (under) or its right (beside), to the reply.
  const d =
    note.side === 'under'
      ? `M${b.left - 4} ${b.top - 2} H${vx} V${mid} H${note.x - 4}`
      : `M${b.right + 6} ${b.top - 2} H${b.right + 12} V${b.bottom + 2} H${b.right + 6} M${b.right + 12} ${(b.top + b.bottom) / 2} H${note.x - 6}`;
  return (
    <div className="sheet-note" data-testid="sheet-note" role="note" aria-label={`Kalima: ${note.lines.join(' ')}`}>
      <svg className="sheet-note__bracket" aria-hidden>
        <path d={d} className={animate ? 'is-new' : undefined} pathLength={1} />
      </svg>
      {note.lines.map((l, i) => (
        <div key={i} className={`sheet-note__line ${animate ? 'is-new' : ''}`} style={{ left: note.x, top: top + i * ROW, width: NOTE_W, '--d': `${0.5 + i * 1.1}s` } as CSSProperties}>
          {l}
        </div>
      ))}
    </div>
  );
}
