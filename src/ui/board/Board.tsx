/*
  Board.tsx: the board panel of the workspace (design section 4). The hero of Kalima.

    toolbar   "Board", the tool (Type | Pen | Eraser), the Pen toggle (show the pen while the
              tutor writes), the Pace menu (Calm / Normal / Quick), three paper swatches
              (lined, grid, plain) and a close button. Pace, paper and pen are remembered on
              this device (sheetPrefs.ts).
    paper     Sheet.tsx: the student's lines, then the tutor's drawing and lines.
    tray      WritingTray.tsx: type a step, or drag the grip up to write by hand.
    footer    "Kalima's lines": Next line, Show all (Revision only), Plain text.

  Line by line: the tutor never shows a whole solution at once. A reply's board lines are
  revealed one at a time; the student presses Next line for the next one. In Assignment the
  sheet only ever holds the next small move, so Show all is hidden.

  What gets written: the board compares what is on the paper now with what was there
  before, and only the new things are written (a new tutor step, a step the student just
  typed, the marks of a new check). Everything else is already on the paper.
*/
import { useEffect, useRef, useState } from 'react';
import { Gauge, PencilLine, Type, X } from 'lucide-react';
import { Sheet, type Annotation, type PaperRow } from '../Sheet';
import { PAPERS, SPEEDS, setSheetPrefs, useReducedMotion, useSheetPrefs, type Paper, type Speed } from '../sheetPrefs';
import type { Sheet as SheetData } from '../../domain/schemas';
import { plainMath } from '../../domain/mathFormat';
import { WritingTray, TRAY_CLOSED } from './WritingTray';
import type { InkLine } from './ink';
import { cx } from '../components';
import { Term } from '../Term';
import './board.css';

import type { BoardEntry } from '../../data/db';
export type { BoardEntry };
export type Tool = 'type' | 'pen' | 'erase';

export type BoardProps = {
  mode: 'assignment' | 'revision';
  title: string;
  entries: BoardEntry[];
  tutor: { msgId: string; sheet: SheetData } | null;
  revealed: number;
  onReveal: (n: number) => void;
  marks: { msgId: string; annotations: Annotation[] } | null;
  /** The tutor's message just arrived: write its first step when the board opens. */
  fresh: boolean;
  onAddText: (text: string) => void;
  onAddInk: (ink: InkLine) => void;
  onErase: (id: string) => void;
  /** A field under a handwritten line, when Kalima needs it typed to check it. */
  below?: (id: string) => React.ReactNode;
  onClose: () => void;
  stepHint: string;
};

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

export function Board(p: BoardProps) {
  const { paper, speed, pen } = useSheetPrefs();
  const reduced = useReducedMotion();
  const [plain, setPlain] = useState(false);
  const [tool, setTool] = useState<Tool>('type');
  const [tray, setTray] = useState(TRAY_CLOSED);
  const total = tutorSteps(p.tutor?.sheet);
  const shown = Math.min(p.revealed, total);
  const assignment = p.mode === 'assignment';

  // What is on the paper now, and what was there before: only the difference is written.
  const snap: Snap = {
    msgId: p.tutor?.msgId ?? null,
    revealed: shown,
    ids: p.entries.map((e) => e.id),
    marksId: p.marks?.msgId ?? null,
  };
  const key = `${snap.msgId}|${snap.revealed}|${snap.ids.join(',')}|${snap.marksId}`;
  const [st, setSt] = useState(() => {
    const before: Snap = p.fresh ? { ...snap, msgId: null, revealed: 0, marksId: null } : snap;
    return { key, snap, anim: diff(before, snap), run: 0 };
  });
  if (st.key !== key) setSt({ key, snap, anim: diff(st.snap, snap), run: st.run + 1 });
  const anim = st.anim;

  // The paper rows: the student's lines (numbered), then the tutor's steps shown so far.
  const marksByLine = new Map<number, Annotation[]>();
  for (const a of p.marks?.annotations ?? []) marksByLine.set(a.studentLine, [...(marksByLine.get(a.studentLine) ?? []), a]);
  const rows: PaperRow[] = p.entries.map((e, i) =>
    e.ink
      ? { id: e.id, type: 'ink', ink: e.ink, num: i + 1, marks: marksByLine.get(i + 1), marksAnimate: anim.marks }
      : {
          id: e.id,
          type: 'text',
          who: 'student',
          text: e.text ?? '',
          num: i + 1,
          marks: marksByLine.get(i + 1),
          animate: anim.students.includes(e.id),
          marksAnimate: anim.marks,
        },
  );
  if (p.tutor) {
    const sh = p.tutor.sheet;
    let step = 0;
    if (sh.figure) {
      if (step < shown) rows.push({ id: `${p.tutor.msgId}:fig`, type: 'figure', figure: sh.figure, animate: anim.tutorFrom !== null && step >= anim.tutorFrom });
      step++;
    }
    sh.lines.forEach((l, j) => {
      if (step < shown)
        rows.push({
          id: `${p.tutor!.msgId}:${j}`,
          type: 'text',
          who: 'tutor',
          text: plainMath(l.text),
          note: l.kind === 'note',
          animate: anim.tutorFrom !== null && step >= anim.tutorFrom,
        });
      step++;
    });
  }

  const pickTool = (t: Tool) => {
    setTool(t);
    setTray((h) => (t === 'type' ? TRAY_CLOSED : Math.max(h, 280)));
  };
  const onTray = (h: number) => {
    setTray(h);
    // The tray decides the tool: open means writing by hand (or erasing), closed means typing.
    setTool((t) => (h >= 150 ? (t === 'erase' ? 'erase' : 'pen') : 'type'));
  };

  return (
    <section className="board" aria-label="Board" data-testid="board">
      <div className="board__bar">
        <h2 className="board__title">Board</h2>
        <div className="board__tools" role="group" aria-label="Tool">
          {(['type', 'pen', 'erase'] as Tool[]).map((t) => (
            <button key={t} type="button" className={cx('board__tool', tool === t && 'is-on')} aria-pressed={tool === t} onClick={() => pickTool(t)} data-testid={`tool-${t}`}>
              {t === 'type' ? 'Type' : t === 'pen' ? 'Pen' : 'Eraser'}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button
          type="button"
          className={cx('board__pen', pen && 'is-on')}
          aria-pressed={pen}
          title="Show the pen while Kalima writes"
          onClick={() => setSheetPrefs({ pen: !pen })}
          data-testid="pen-toggle"
        >
          <PencilLine size={15} aria-hidden /> Pen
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
              onClick={() => setSheetPrefs({ paper: id })}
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

      <div className="board__body">
        <Sheet
          title={p.title}
          progress={total ? `Kalima · step ${shown} of ${total}` : undefined}
          rows={rows}
          runKey={st.run}
          plain={plain}
          erasing={tool === 'erase'}
          onErase={p.onErase}
          below={p.below}
          empty={
            <p className="board__empty">
              Write your first step below, or ask Kalima.
            </p>
          }
        />
        <WritingTray
          height={tray}
          onHeight={onTray}
          tool={tool}
          onTool={pickTool}
          placeholder={p.stepHint}
          onWrite={p.onAddText}
          onAddInk={p.onAddInk}
        />
        <div className="board__foot">
          <span className="board__foot-label">
            <Term>Kalima</Term>&apos;s lines
          </span>
          <button type="button" className={cx('board__plain', plain && 'is-on')} aria-pressed={plain} onClick={() => setPlain((v) => !v)} title="Show the board as plain text">
            <Type size={13} aria-hidden /> Plain text
          </button>
          <span className="grow" />
          <button
            type="button"
            className="pill pill--blue"
            disabled={!total || shown >= total}
            onClick={() => p.onReveal(shown + 1)}
            data-testid="next-line"
            translate="no"
          >
            Next line
          </button>
          {!assignment && (
            <button type="button" className="pill pill--outlined" disabled={!total || shown >= total} onClick={() => p.onReveal(total)} data-testid="show-all" translate="no">
              Show all
            </button>
          )}
        </div>
      </div>
    </section>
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
