/*
  Sheet.tsx: the signature element (spec section 8). A sheet of paper where the tutor
  writes beside the student, line by line, like a teacher with a pen.

  Two uses:
    - "write":    the tutor writes lines (a worked example in revision, a short reminder
                  or counterexample in an assignment). Each line is revealed left to right
                  with clip-path at about 22 characters per second, a pen following the edge,
                  and a 250 ms pause between lines.
    - "feedback": the student's own lines appear at once (they wrote them), then the tutor's
                  marks are drawn on top: a hand-drawn circle, a strike-through, a check mark,
                  or a gap marker "a step is missing here" between two lines.

  Accessibility: every line is real text (screen readers read it even while animating),
  "Plain text" shows the same content in the UI font with no animation, and
  prefers-reduced-motion turns all animation off (see sheet.css).
*/
import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { PenLine, Type, X } from 'lucide-react';
import type { Sheet as SheetData } from '../domain/schemas';
import { plainMath } from '../domain/mathFormat';
import './sheet.css';

const CHARS_PER_SECOND = 22;
const LINE_PAUSE = 0.25;
const MARK_DURATION = 0.55;

export type SheetProps = {
  sheet: SheetData;
  /** For step feedback: the student's own work the annotations refer to. */
  studentWork?: string;
  onClose?: () => void;
  /** Changes when a new reply arrives, to replay the animation. */
  replayKey?: string;
  accent?: 'assignment' | 'revision';
};

type Timed = { text: string; kind: 'write' | 'note' | 'student'; delay: number; dur: number };

export function Sheet({ sheet, studentWork, onClose, replayKey, accent = 'revision' }: SheetProps) {
  const [plain, setPlain] = useState(false);
  const feedback = Boolean(studentWork && sheet.annotations?.length);

  // Lines and their timing. Student lines appear instantly; tutor lines are written.
  const { lines, marksStart } = useMemo(() => {
    const out: Timed[] = [];
    let t = 0.15;
    if (feedback) {
      for (const l of (studentWork ?? '').split('\n'))
        out.push({ text: l, kind: 'student', delay: 0, dur: 0 });
      return { lines: out, marksStart: 0.35 };
    }
    for (const l of sheet.lines) {
      const text = plainMath(l.text);
      const dur = Math.max(0.35, text.length / CHARS_PER_SECOND);
      out.push({ text, kind: l.kind, delay: t, dur });
      t += dur + LINE_PAUSE;
    }
    return { lines: out, marksStart: t };
  }, [sheet, studentWork, feedback]);

  // Restart animations when a new reply arrives.
  const [run, setRun] = useState(0);
  useEffect(() => setRun((r) => r + 1), [replayKey]);

  const annotations = sheet.annotations ?? [];
  const annByLine = new Map<number, typeof annotations>();
  annotations.forEach((a) =>
    annByLine.set(a.studentLine, [...(annByLine.get(a.studentLine) ?? []), a]),
  );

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
        <div className="row">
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
      </header>

      {plain ? (
        <ol className="sheet__plain">
          {lines.map((l, i) => (
            <li key={i} className={l.kind === 'note' ? 'is-note' : undefined}>
              {l.text || ' '}
              {feedback &&
                annByLine.get(i + 1)?.map((a, j) => (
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
        <div className="sheet__paper" key={run}>
          {lines.map((l, i) => {
            const anns = annByLine.get(i + 1) ?? [];
            const style = { '--delay': `${l.delay}s`, '--dur': `${l.dur}s` } as CSSProperties;
            return (
              <Fragment key={i}>
                <div className={`sheet__line sheet__line--${l.kind}`}>
                  {feedback && (
                    <span className="sheet__num" aria-hidden>
                      {i + 1}
                    </span>
                  )}
                  <span
                    className={`sheet__ink ${l.kind !== 'student' ? 'is-writing' : ''}`}
                    style={style}
                  >
                    {l.text || ' '}
                    {l.kind !== 'student' && (
                      <PenLine className="sheet__pen" aria-hidden style={style} />
                    )}
                    {anns
                      .filter((a) => a.mark !== 'gap')
                      .map((a, j) => (
                        <Mark key={j} mark={a.mark} delay={marksStart + j * 0.5 + i * 0.15} />
                      ))}
                  </span>
                  {anns
                    .filter((a) => a.mark !== 'gap' && a.note)
                    .map((a, j) => (
                      <span
                        key={j}
                        className={`sheet__note sheet__note--${a.mark}`}
                      title={a.note}
                        style={{ '--delay': `${marksStart + 0.4 + i * 0.15}s` } as CSSProperties}
                      >
                        {a.note}
                      </span>
                    ))}
                </div>
                {anns
                  .filter((a) => a.mark === 'gap')
                  .slice(0, 1)
                  .map((a, j) => (
                    <Gap
                      key={`g${j}`}
                      note={a.note || 'a step is missing here'}
                      delay={marksStart + 0.2}
                    />
                  ))}
              </Fragment>
            );
          })}
        </div>
      )}
    </section>
  );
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
  const style = { '--delay': `${delay}s`, '--mdur': `${MARK_DURATION}s` } as CSSProperties;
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
    <div className="sheet__line sheet__gap" style={{ '--delay': `${delay}s` } as CSSProperties}>
      <svg className="sheet__caret" viewBox="0 0 40 24" aria-hidden>
        <path pathLength={1} d="M4 20 L 20 4 L 36 20" />
      </svg>
      <span className="sheet__gap-note">{note}</span>
    </div>
  );
}
