/*
  Splitter.tsx: drag handles between panels, like Claude (Journée Notebook, N2).

  One between the sidebar and the chat, one between the chat and the board. A 6 px hit area
  with a 2 px line on hover, `cursor: col-resize`, role="separator" with its value, arrow keys
  move it by 24 px, a double-click resets it. Sizes are saved on this device (localStorage,
  inside try/catch: a private window keeps them for the visit). On phones there is no handle:
  the sidebar is a drawer and the board is full screen.
*/
import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const read = (key: string, d: number) => {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : d;
  } catch {
    return d;
  }
};

/** A panel width remembered on this device. `clamp` keeps it inside the limits of the moment. */
export function usePanelSize(key: string, initial: number) {
  const [w, setW] = useState(() => read(key, initial));
  const set = useCallback(
    (v: number) => {
      setW(v);
      try {
        localStorage.setItem(key, String(Math.round(v)));
      } catch {
        /* storage blocked: the size lasts for this visit */
      }
    },
    [key],
  );
  const reset = useCallback(() => {
    setW(initial);
    try {
      localStorage.removeItem(key);
    } catch {
      /* nothing saved */
    }
  }, [key, initial]);
  return [w, set, reset] as const;
}

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  /** +1: dragging right makes the panel wider (a sidebar on the left); -1 for a panel on the right. */
  dir: 1 | -1;
  onChange: (v: number) => void;
  onReset: () => void;
  testId?: string;
};

export function Splitter({ label, value, min, max, dir, onChange, onReset, testId }: Props) {
  const drag = useRef<{ x: number; w: number } | null>(null);
  const raf = useRef(0);
  const [active, setActive] = useState(false);
  const clamp = (v: number) => Math.round(Math.max(min, Math.min(max, v)));

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    e.preventDefault();
    drag.current = { x: e.clientX, w: value };
    setActive(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const v = clamp(d.w + (e.clientX - d.x) * dir);
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => onChange(v));
  };
  const up = () => {
    drag.current = null;
    setActive(false);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 24 * dir : e.key === 'ArrowLeft' ? -24 * dir : 0;
    if (step) {
      e.preventDefault();
      onChange(clamp(value + step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(dir > 0 ? min : max);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(dir > 0 ? max : min);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onReset();
    }
  };

  return (
    <div
      className={`splitter ${active ? 'is-active' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={Math.round(max)}
      tabIndex={0}
      title={`${label}. Drag, or use the arrow keys. Double-click to reset.`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={onReset}
      onKeyDown={key}
      data-testid={testId}
    />
  );
}
