/*
  Board.tsx: the board panel of the workspace. Since the Journée Notebook it is one notebook
  page, not a sheet with a writing tray under it.

    toolbar   "Board", the tools (Pen, Eraser, Type, and the Goodnotes-style tools of N6), the
              Pen toggle (show the pen while the tutor writes), the Pace menu, three paper
              swatches (this page's paper) and a close button.
    page      Sheet.tsx: ruled paper with the rows in the flow (the student's typed lines, the
              tutor's drawings and blue lines) and, over it, InkLayer.tsx: the student's own
              strokes, written anywhere on the page.
    type bar  "Type a line": what is typed is prettified (^2 -> ², sqrt(x) -> √x) and written in
              Kalam on the next free rule.
    footer    "Kalima's lines": Next line, Show all (Revision only), Plain text.

  Both voices on one page: the tutor's next line goes on the first free rule under the last
  thing written, by the student or by the tutor (notebook.ts), like a teacher writing in the
  student's exercise book. Line by line as before: a reply's lines are revealed one at a
  time with Next line; in Assignment, Show all is hidden.

  What gets written: the board compares what is on the paper now with what was there
  before, and only the new things are animated (a new tutor step, a line the student just
  typed, the marks of a new check). Everything else is already on the paper.

  Undo / Redo: every change to the page (ink, typed lines, erasing) goes through commit(),
  which keeps the page as it was on a stack per page. Ctrl+Z / Ctrl+Shift+Z.
*/
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Eraser, Gauge, Highlighter, Lasso, Maximize2, Minus, PenLine, PencilLine, Plus, Redo2, Type, Undo2, X, type LucideIcon } from 'lucide-react';
import { Sheet, type Annotation, type PaperRow } from '../Sheet';
import { PAPERS, PEN_WIDTHS, SPEEDS, setSheetPrefs, useReducedMotion, useSheetPrefs, type Paper, type SheetPrefs, type Speed } from '../sheetPrefs';
import { FEATURES } from '../features';
import { LassoSelection, SheetNoteView } from './Lasso';
import { Dictation } from './Dictation';
import { circledContent, placeNote } from './askSheet';
import { INK_VAR } from './InkLayer';
import type { InkStroke } from '../../data/db';
import type { Sheet as SheetData } from '../../domain/schemas';
import type { BoardPage, SheetNote } from '../../data/db';
import { plainMath } from '../../domain/mathFormat';
import { prettyMath } from './ink';
import { InkLayer, type InkTool } from './InkLayer';
import { inkEndRow, studentLines } from './notebook';
import { randomId } from '../../data/remote';
import { cx } from '../components';
import { Term } from '../Term';
import './board.css';

import type { BoardEntry } from '../../data/db';
export type { BoardEntry };

export type TutorBlock = { msgId: string; ts: number; sheet: SheetData; revealed: number };

export type BoardProps = {
  mode: 'assignment' | 'revision';
  title: string;
  page: BoardPage;
  onPage: (next: BoardPage) => void;
  /** The tutor's boards written on this page, oldest first. */
  tutors: TutorBlock[];
  /** The board that Next line and Show all act on (the latest, or the one opened from the chat). */
  currentId: string | null;
  onReveal: (msgId: string, n: number) => void;
  marks: { msgId: string; annotations: Annotation[] } | null;
  /** The tutor's message just arrived: write its first step when the board opens. */
  fresh: boolean;
  /** A field under a handwritten line, when Kalima needs it typed to check it. */
  below?: (id: string) => ReactNode;
  onClose: () => void;
  stepHint: string;
  /** The notebook tabs (N5), shown under the toolbar. */
  tabs?: ReactNode;
  /** Width on wide screens, set by the splitter (N2). */
  width?: number;
  /** "Ask Kalima" on a lasso selection (A7): the reply's lines, or a request to type what was circled. */
  onAsk?: (ids: string[], question: string, typed?: string) => Promise<AskResult>;
  /** Dictation into the board (A8): off in Assignment unless the teacher allows it. */
  dictation?: { allowed: boolean; toNotation?: (phrase: string) => Promise<string | null> };
};

export type AskResult = { ok: true; msgId: string; lines: string[] } | { ok: false; needText?: boolean; error?: string };

const PAPER_LABEL: Record<Paper, string> = { lined: 'Lined paper', grid: 'Grid paper (5 mm squares)', plain: 'Plain paper' };
const SPEED_LABEL: Record<Speed, string> = { calm: 'Calm', normal: 'Normal', quick: 'Quick' };

/** Number of steps of a tutor sheet: its drawing counts as the first step. */
export function tutorSteps(sheet: SheetData | undefined): number {
  if (!sheet) return 0;
  return (sheet.figure ? 1 : 0) + sheet.lines.length;
}

type Snap = { msgId: string | null; revealed: number; ids: string[]; marksId: string | null };
type Anim = { tutorFrom: number | null; students: string[]; marks: boolean };

function diff(prev: Snap, cur: Snap): Anim {
  const tutorFrom = cur.msgId && cur.msgId !== prev.msgId ? 0 : cur.revealed > prev.revealed ? prev.revealed : null;
  return { tutorFrom, students: cur.ids.filter((id) => !prev.ids.includes(id)), marks: Boolean(cur.marksId && cur.marksId !== prev.marksId) };
}

// ---------- Undo / Redo, one stack per page (kept while the app is open) ----------
type PageSnap = Pick<BoardPage, 'entries' | 'strokes' | 'typed' | 'notes'>;
const HISTORY = new Map<string, { undo: PageSnap[]; redo: PageSnap[] }>();
const historyOf = (id: string) => {
  let h = HISTORY.get(id);
  if (!h) HISTORY.set(id, (h = { undo: [], redo: [] }));
  return h;
};

/** Phones and tablets without a mouse start on Type, so a finger scrolls the page. */
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
let lastTool: InkTool | null = null;

export function Board(p: BoardProps) {
  const prefs = useSheetPrefs();
  const { speed, pen } = prefs;
  const paper = p.page.paper ?? prefs.paper;
  const reduced = useReducedMotion();
  const [plain, setPlain] = useState(false);
  const [tool, setToolState] = useState<InkTool>(() => lastTool ?? (coarse() ? 'type' : 'pen'));
  const [draft, setDraft] = useState('');
  const [selection, setSelection] = useState<string[]>([]);
  const [preview, setPreview] = useState<InkStroke[] | null>(null);
  const [pop, setPop] = useState<InkTool | null>(null);
  const [zoom, setZoomState] = useState(1);
  const setZoom = useCallback((z: number) => setZoomState(Math.round(Math.max(0.75, Math.min(2, z)) * 100) / 100), []);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [, bump] = useState(0);
  const typeRef = useRef<HTMLInputElement>(null);
  const setTool = useCallback((t: InkTool) => {
    lastTool = t;
    setToolState(t);
    setSelection([]);
    setPop(null);
    if (t === 'type') requestAnimationFrame(() => typeRef.current?.focus());
  }, []);
  // A second click on the tool in use opens its options (colours, widths, eraser mode).
  const clickTool = (t: InkTool) => {
    if (t === tool && (t === 'pen' || t === 'highlighter' || t === 'erase')) setPop((x) => (x === t ? null : t));
    else setTool(t);
  };
  useEffect(() => {
    if (!pop) return;
    const away = (e: PointerEvent) => !(e.target as HTMLElement).closest?.('.toolpop, .board__tool') && setPop(null);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPop(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [pop]);

  // Zoom (N6): Ctrl + wheel on desktop, a pinch on touch screens, 75 % to 200 %.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || !FEATURES.zoom) return;
    let z = zoom;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      z = Math.max(0.75, Math.min(2, z * Math.exp(-e.deltaY / 400)));
      setZoom(z);
    };
    let pinch: { d: number; z: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = { d: dist(e.touches), z };
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      z = Math.max(0.75, Math.min(2, (pinch.z * dist(e.touches)) / pinch.d));
      setZoom(z);
    };
    const onEnd = () => {
      pinch = null;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
    };
  }, [zoom, setZoom]);
  const assignment = p.mode === 'assignment';
  const current = p.tutors.find((t) => t.msgId === p.currentId) ?? null;
  const total = tutorSteps(current?.sheet);
  const shown = Math.min(current?.revealed ?? 0, total);
  const page = p.page;

  // ---------- every change to the page goes through here ----------
  const pageRef = useRef(page);
  useEffect(() => {
    pageRef.current = page;
  }, [page]);
  const onPage = p.onPage;
  const apply = useCallback(
    (next: BoardPage) => {
      pageRef.current = next;
      onPage(next);
      bump((n) => n + 1);
    },
    [onPage],
  );
  const commit = useCallback(
    (patch: Partial<PageSnap>) => {
      const cur = pageRef.current;
      const h = historyOf(cur.id);
      h.undo.push({ entries: cur.entries, strokes: cur.strokes, typed: cur.typed, notes: cur.notes });
      if (h.undo.length > 100) h.undo.shift();
      h.redo = [];
      apply({ ...cur, ...patch });
    },
    [apply],
  );
  const undo = useCallback(() => {
    const cur = pageRef.current;
    const h = historyOf(cur.id);
    const prev = h.undo.pop();
    if (!prev) return;
    h.redo.push({ entries: cur.entries, strokes: cur.strokes, typed: cur.typed, notes: cur.notes });
    setSelection([]);
    apply({ ...cur, ...prev });
  }, [apply]);
  const redo = useCallback(() => {
    const cur = pageRef.current;
    const h = historyOf(cur.id);
    const next = h.redo.pop();
    if (!next) return;
    h.undo.push({ entries: cur.entries, strokes: cur.strokes, typed: cur.typed, notes: cur.notes });
    setSelection([]);
    apply({ ...cur, ...next });
  }, [apply]);
  const hist = historyOf(page.id);

  // Keyboard: P pen, E eraser, T type, Ctrl+Z / Ctrl+Shift+Z (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const map: Record<string, InkTool> = { p: 'pen', h: 'highlighter', e: 'erase', t: 'type', ...(FEATURES.lasso ? { l: 'lasso' as const } : {}) };
      if ((k === 'delete' || k === 'backspace') && selectionRef.current.length) {
        e.preventDefault();
        const ids = new Set(selectionRef.current);
        commit({ strokes: pageRef.current.strokes.filter((s) => !ids.has(s.id)) });
        setSelection([]);
        return;
      }
      if (map[k]) {
        e.preventDefault();
        setTool(map[k]);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [undo, redo, setTool, commit]);
  const selectionRef = useRef<string[]>([]);
  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  // What is on the paper now, and what was there before: only the difference is written.
  const snap: Snap = {
    msgId: current?.msgId ?? null,
    revealed: shown,
    ids: page.entries.map((e) => e.id),
    marksId: p.marks?.msgId ?? null,
  };
  const key = `${snap.msgId}|${snap.revealed}|${snap.ids.join(',')}|${snap.marksId}`;
  const [st, setSt] = useState(() => {
    const before: Snap = p.fresh ? { ...snap, msgId: null, revealed: 0, marksId: null } : snap;
    return { key, snap, anim: diff(before, snap), run: 0 };
  });
  if (st.key !== key) setSt({ key, snap, anim: diff(st.snap, snap), run: st.run + 1 });
  const anim = st.anim;

  // The student's lines, top to bottom, numbered: typed rows and handwritten bands.
  const lines = studentLines(page);
  const numOf = new Map(lines.map((l, i) => [l.id, i + 1]));
  const marksByLine = new Map<number, Annotation[]>();
  for (const a of p.marks?.annotations ?? []) marksByLine.set(a.studentLine, [...(marksByLine.get(a.studentLine) ?? []), a]);

  // The rows in the flow, in time order: the student's typed lines and the tutor's boards.
  // Each one starts under the ink written before it.
  type Item = { ts: number; rows: PaperRow[] };
  const items: Item[] = page.entries.map((e, i) => {
    const ts = e.ts ?? i;
    const num = numOf.get(e.id);
    const marks = num ? marksByLine.get(num) : undefined;
    const minRow = inkEndRow(page.strokes, ts);
    const row: PaperRow = e.ink
      ? { id: e.id, type: 'ink', ink: e.ink, num, marks, marksAnimate: anim.marks, minRow }
      : { id: e.id, type: 'text', who: 'student', text: e.text ?? '', num, marks, animate: anim.students.includes(e.id), marksAnimate: anim.marks, minRow };
    return { ts, rows: [row] };
  });
  for (const t of p.tutors) {
    const isCur = t.msgId === current?.msgId;
    const upto = isCur ? shown : Math.min(t.revealed, tutorSteps(t.sheet));
    const from = isCur ? anim.tutorFrom : null;
    const rows: PaperRow[] = [];
    let step = 0;
    if (t.sheet.figure) {
      if (step < upto) rows.push({ id: `${t.msgId}:fig`, type: 'figure', figure: t.sheet.figure, animate: from !== null && step >= from });
      step++;
    }
    t.sheet.lines.forEach((l, j) => {
      if (step < upto)
        rows.push({ id: `${t.msgId}:${j}`, type: 'text', who: 'tutor', text: plainMath(l.text), note: l.kind === 'note', animate: from !== null && step >= from });
      step++;
    });
    if (rows.length) {
      rows[0] = { ...rows[0], minRow: inkEndRow(page.strokes, t.ts) };
      items.push({ ts: t.ts, rows });
    }
  }
  items.sort((a, b) => a.ts - b.ts);
  const rows = items.flatMap((i) => i.rows);
  // Plain text: the handwritten bands are listed too, with what they say once read.
  const plainRows: PaperRow[] = plain
    ? [
        ...rows,
        ...lines
          .filter((l) => l.kind === 'band')
          .map((l): PaperRow => ({ id: l.id, type: 'text', who: 'student', text: l.text || 'Handwritten line (not read yet)', num: numOf.get(l.id) })),
      ]
    : rows;

  const bands = lines.flatMap((l) =>
    l.kind === 'band' ? [{ band: l.band, num: numOf.get(l.id) ?? 0, marks: marksByLine.get(numOf.get(l.id) ?? 0) ?? [], below: p.below?.(l.id) }] : [],
  );

  const write = () => {
    const t = prettyMath(draft.trim());
    if (!t) return;
    commit({ entries: [...pageRef.current.entries, { id: randomId('e-'), text: t, ts: Date.now() }] });
    setDraft('');
  };
  const eraseRow = (id: string) => commit({ entries: pageRef.current.entries.filter((e) => e.id !== id) });

  const TOOLS: { id: InkTool; label: string; key: string; icon: LucideIcon }[] = [
    { id: 'pen', label: 'Pen', key: 'P', icon: PenLine },
    { id: 'highlighter', label: 'Highlighter', key: 'H', icon: Highlighter },
    { id: 'erase', label: 'Eraser', key: 'E', icon: Eraser },
    ...(FEATURES.lasso ? [{ id: 'lasso' as const, label: 'Lasso', key: 'L', icon: Lasso }] : []),
    { id: 'type', label: 'Type', key: 'T', icon: Type },
  ];

  return (
    <section className="board" aria-label="Board" data-testid="board" style={p.width ? { width: p.width, flexBasis: p.width } : undefined}>
      <div className="board__bar">
        {/* The tabs say which page is open; the title stays for screen readers. */}
        <h2 className="sr-only">Board</h2>
        <div className="board__tools" role="group" aria-label="Tool">
          {TOOLS.map((t) => (
            <span key={t.id} className="board__toolwrap">
              <button
                type="button"
                className={cx('board__tool', tool === t.id && 'is-on')}
                aria-pressed={tool === t.id}
                aria-label={t.label}
                aria-haspopup={t.id === 'pen' || t.id === 'highlighter' || t.id === 'erase' ? 'dialog' : undefined}
                aria-expanded={pop === t.id ? true : undefined}
                onClick={() => clickTool(t.id)}
                data-tip={`${t.label} (${t.key})`}
                data-testid={`tool-${t.id}`}
              >
                <t.icon size={16} aria-hidden />
                {t.id === 'pen' && <span className="board__tooldot" style={{ background: INK_VAR[prefs.penColor] }} aria-hidden />}
                {t.id === 'highlighter' && <span className="board__tooldot" style={{ background: INK_VAR[prefs.hlColor] }} aria-hidden />}
              </button>
              {pop === t.id && <ToolPop tool={t.id} prefs={prefs} />}
            </span>
          ))}
          <span className="board__toolsep" aria-hidden />
          <button type="button" className="board__tool" aria-label="Undo" data-tip="Undo (Ctrl+Z)" disabled={!hist.undo.length} onClick={undo} data-testid="undo">
            <Undo2 size={16} aria-hidden />
          </button>
          <button type="button" className="board__tool" aria-label="Redo" data-tip="Redo (Ctrl+Shift+Z)" disabled={!hist.redo.length} onClick={redo} data-testid="redo">
            <Redo2 size={16} aria-hidden />
          </button>
        </div>
        <span className="grow" />
        <button
          type="button"
          className={cx('board__pen', pen && 'is-on')}
          aria-pressed={pen}
          aria-label="Show the pen while Kalima writes"
          data-tip="Show the pen while Kalima writes"
          onClick={() => setSheetPrefs({ pen: !pen })}
          data-testid="pen-toggle"
        >
          <PencilLine size={15} aria-hidden />
        </button>
        {!plain && !reduced && <PaceMenu speed={speed} />}
        <div className="board__papers" role="group" aria-label="Paper" data-testid="sheet-paper-format">
          {PAPERS.map((id) => (
            <button
              key={id}
              type="button"
              className={cx('board__swatch', paper === id && 'is-on')}
              aria-pressed={paper === id}
              aria-label={PAPER_LABEL[id]}
              title={PAPER_LABEL[id]}
              onClick={() => {
                // This page keeps its paper; the choice also becomes the default for new pages.
                apply({ ...pageRef.current, paper: id });
                setSheetPrefs({ paper: id });
              }}
              data-testid={`paper-${id}`}
            >
              <span className={`swatch swatch--${id}`} />
            </button>
          ))}
        </div>
        <button type="button" className="icon-btn board__close" aria-label="Close the board" onClick={p.onClose} data-testid="close-board">
          <X size={18} aria-hidden />
          <span className="board__close-label" aria-hidden>
            Close
          </span>
        </button>
      </div>
      {p.tabs}

      <div className="board__body" ref={bodyRef}>
        <Sheet
          zoom={FEATURES.zoom ? zoom : 1}
          title={p.title}
          progress={total ? `Kalima · step ${shown} of ${total}` : undefined}
          rows={plainRows}
          runKey={st.run}
          plain={plain}
          paper={paper}
          erasing={tool === 'erase'}
          onErase={eraseRow}
          below={p.below}
          inkEnd={inkEndRow(page.strokes)}
          empty={
            page.strokes.length ? undefined : (
              <p className="board__empty">{tool === 'type' ? 'Type a line below, pick the Pen to write on the page, or ask Kalima.' : 'Write anywhere on the page, or ask Kalima.'}</p>
            )
          }
          layer={(n) => (
            <InkLayer
              rows={n}
              strokes={preview ?? page.strokes}
              tool={tool}
              pen={{ color: prefs.penColor, width: prefs.penWidth }}
              highlighter={{ color: prefs.hlColor, width: 16 }}
              eraseMode={prefs.eraseMode}
              eraseHighlighterOnly={prefs.eraseHl}
              scribble={FEATURES.scribbleToErase}
              straightenOn={FEATURES.holdToStraighten}
              onStrokes={(next) => commit({ strokes: next })}
              onEraseRow={eraseRow}
              bands={bands}
              selection={selection}
              onSelect={setSelection}
            >
              {(page.notes ?? []).map((n) => (
                <SheetNoteView key={n.id} note={n} animate={!reduced && Date.now() - n.ts < 4000} />
              ))}
              {tool === 'lasso' && selection.length > 0 && (
                <LassoSelection
                  strokes={page.strokes}
                  ids={selection}
                  zoom={FEATURES.zoom ? zoom : 1}
                  onAsk={
                    p.onAsk
                      ? async (question, typed, pageW) => {
                          const ids = selection;
                          const r = await p.onAsk!(ids, question, typed);
                          if (!r.ok) return r;
                          // Kalima writes on the free rules under (or beside) what was circled; Undo removes it.
                          const cur = pageRef.current;
                          const c = circledContent(cur, ids);
                          const at = placeNote(cur.strokes, c.box, r.lines.length, pageW);
                          const note: SheetNote = { id: randomId('n-'), msgId: r.msgId, ...at, lines: r.lines, box: c.box, ts: Date.now() };
                          commit({ notes: [...(cur.notes ?? []), note] });
                          setSelection([]);
                          return r;
                        }
                      : undefined
                  }
                  onPreview={setPreview}
                  onCommit={(next, sel) => {
                    commit({ strokes: next });
                    setSelection(sel ?? []);
                  }}
                />
              )}
            </InkLayer>
          )}
        />
        <form
          className="typebar"
          onSubmit={(e) => {
            e.preventDefault();
            write();
          }}
        >
          <label htmlFor="board-step" className="sr-only">
            Type a line
          </label>
          <input
            id="board-step"
            ref={typeRef}
            className="typebar__input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={p.stepHint}
            autoComplete="off"
            data-testid="step-input"
          />
          <button type="submit" className="typebar__write" disabled={!draft.trim()} data-testid="write-step">
            Write
          </button>
          {p.dictation && (
            <Dictation
              allowed={p.dictation.allowed}
              toNotation={p.dictation.toNotation}
              onWrite={(t) => {
                const text = prettyMath(t.trim());
                if (text) commit({ entries: [...pageRef.current.entries, { id: randomId('e-'), text, ts: Date.now() }] });
              }}
            />
          )}
        </form>
        <div className="board__foot">
          <span className="board__foot-label">
            <Term>Kalima</Term>&apos;s lines
          </span>
          <button type="button" className={cx('board__plain', plain && 'is-on')} aria-pressed={plain} onClick={() => setPlain((v) => !v)} title="Show the board as plain text">
            <Type size={13} aria-hidden /> Plain text
          </button>
          {FEATURES.zoom && !plain && (
            <span className="zoomer" role="group" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" disabled={zoom <= 0.75} onClick={() => setZoom(zoom - 0.25)} data-testid="zoom-out">
                <Minus size={13} aria-hidden />
              </button>
              <span className="zoomer__val" aria-live="polite" data-testid="zoom-value">
                {Math.round(zoom * 100)} %
              </span>
              <button type="button" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom(zoom + 0.25)} data-testid="zoom-in">
                <Plus size={13} aria-hidden />
              </button>
              <button type="button" aria-label="Fit width" data-tip="Fit width" disabled={zoom === 1} onClick={() => setZoom(1)} data-testid="zoom-fit">
                <Maximize2 size={13} aria-hidden />
              </button>
            </span>
          )}
          <span className="grow" />
          <button
            type="button"
            className="pill pill--blue"
            disabled={!current || !total || shown >= total}
            onClick={() => current && p.onReveal(current.msgId, shown + 1)}
            data-testid="next-line"
            translate="no"
          >
            Next line
          </button>
          {!assignment && (
            <button
              type="button"
              className="pill pill--outlined"
              disabled={!current || !total || shown >= total}
              onClick={() => current && p.onReveal(current.msgId, total)}
              data-testid="show-all"
              translate="no"
            >
              Show all
            </button>
          )}
        </div>
      </div>
      <span hidden data-testid="undo-depth">
        {hist.undo.length}
      </span>
    </section>
  );
}

const PEN_COLORS: { id: SheetPrefs['penColor']; label: string }[] = [
  { id: 'ink', label: 'Ink' },
  { id: 'blue', label: 'Blue' },
  { id: 'red', label: 'Red' },
];
const HL_COLORS: { id: SheetPrefs['hlColor']; label: string }[] = [
  { id: 'yellow', label: 'Yellow' },
  { id: 'green', label: 'Green' },
  { id: 'sky', label: 'Blue' },
];

/** The options of a tool, under its button: colours and widths, or the eraser's mode. */
function ToolPop({ tool, prefs }: { tool: InkTool; prefs: SheetPrefs }) {
  if (tool === 'erase')
    return (
      <div className="toolpop" role="dialog" aria-label="Eraser options" data-testid="eraser-pop">
        <div className="toolpop__head">Eraser</div>
        <div className="toolpop__seg" role="radiogroup" aria-label="Eraser mode">
          {(
            [
              ['stroke', 'Whole stroke'],
              ['precise', 'Precise'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={prefs.eraseMode === id} className={cx(prefs.eraseMode === id && 'is-on')} onClick={() => setSheetPrefs({ eraseMode: id })} data-testid={`erase-${id}`}>
              {label}
            </button>
          ))}
        </div>
        <label className="toolpop__check">
          <input type="checkbox" checked={prefs.eraseHl} onChange={(e) => setSheetPrefs({ eraseHl: e.target.checked })} /> Erase highlighter only
        </label>
        <p className="toolpop__note">With the Pen, a quick zig-zag over your ink erases it too.</p>
      </div>
    );
  const hl = tool === 'highlighter';
  return (
    <div className="toolpop" role="dialog" aria-label={hl ? 'Highlighter options' : 'Pen options'} data-testid={hl ? 'highlighter-pop' : 'pen-pop'}>
      <div className="toolpop__head">{hl ? 'Highlighter' : 'Pen'}</div>
      <div className="toolpop__row" role="radiogroup" aria-label="Colour">
        {(hl ? HL_COLORS : PEN_COLORS).map((c) => {
          const on = hl ? prefs.hlColor === c.id : prefs.penColor === c.id;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={c.label}
              title={c.label}
              className={cx('toolpop__color', on && 'is-on')}
              onClick={() => setSheetPrefs(hl ? { hlColor: c.id as SheetPrefs['hlColor'] } : { penColor: c.id as SheetPrefs['penColor'] })}
            >
              <span style={{ background: INK_VAR[c.id], opacity: hl ? 0.55 : 1 }} />
            </button>
          );
        })}
      </div>
      {!hl && (
        <div className="toolpop__row" role="radiogroup" aria-label="Width">
          {PEN_WIDTHS.map((w, i) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={prefs.penWidth === w}
              aria-label={['Fine', 'Medium', 'Bold'][i]}
              title={['Fine', 'Medium', 'Bold'][i]}
              className={cx('toolpop__width', prefs.penWidth === w && 'is-on')}
              onClick={() => setSheetPrefs({ penWidth: w })}
            >
              <span style={{ height: w + 0.5 }} />
            </button>
          ))}
        </div>
      )}
      {!hl && <p className="toolpop__note">Draw a line, triangle or circle and hold still: it straightens.</p>}
    </div>
  );
}

/** The writing speed: a small menu next to the Pen toggle. */
function PaceMenu({ speed }: { speed: Speed }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="pace" ref={ref}>
      <button
        type="button"
        className="board__pace"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Writing pace"
        data-tip="Writing pace"
        onClick={() => setOpen((o) => !o)}
        data-testid="sheet-speed"
      >
        <Gauge size={15} aria-hidden />
      </button>
      {open && (
        <div className="pace__menu" role="menu" aria-label="Writing pace">
          <div className="pace__head">Pace</div>
          {(Object.keys(SPEEDS) as Speed[]).map((s) => (
            <button
              key={s}
              type="button"
              role="menuitemradio"
              aria-checked={speed === s}
              className={cx('pace__item', speed === s && 'is-on')}
              onClick={() => {
                setSheetPrefs({ speed: s });
                setOpen(false);
              }}
              data-testid={`pace-${s}`}
            >
              {SPEED_LABEL[s]}
              <span className="pace__cps">{SPEEDS[s]} letters/s</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
