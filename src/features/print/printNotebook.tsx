/*
  printNotebook.tsx: "Download page" and "Download notebook" as PDF (Journée Notebook, N7).

  Offline and with no new dependency: the pages are drawn into a print view and the browser's
  own print dialog does the rest (the student picks "Save as PDF").

    Download page       the open tab of the board.
    Download notebook   every page of every chat of a course, one page per tab, after a cover
                        (course, teacher, the dates the notebook covers).

  The print view: A4, 15 mm margins. Each page has a header (logo, course, exercise, date),
  the sheet on its own paper with the student's ink, highlighter and typed lines, the tutor's
  lines in blue and whole figures, and a footer "Written with Kalima". It is always printed in
  the light theme, with print-color-adjust: exact so the rules and the blue ink come out.
*/
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LogoMark } from '../../ui/Logo';
import { Sheet, type Annotation, type PaperRow } from '../../ui/Sheet';
import { InkLayer } from '../../ui/board/InkLayer';
import { tutorSteps, type TutorBlock } from '../../ui/board/Board';
import { inkEndRow, studentLines } from '../../ui/board/notebook';
import { plainMath } from '../../domain/mathFormat';
import type { BoardPage, JoinedClass, SessionRecord } from '../../data/db';
import type { AssignmentPackDoc } from '../../domain/schemas';
import './print.css';

export type PrintPage = { course: string; teacher: string; title: string; date: number; page: BoardPage; tutors: TutorBlock[]; marks: Annotation[] };
export type PrintCover = { course: string; teacher: string; from: number; to: number; pages: number };

const dateText = (ts: number) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** The pages of one chat that have something on them, with the tutor's lines and the last marks. */
export function pagesOfSession(rec: SessionRecord, cls: JoinedClass): PrintPage[] {
  const pack = cls.packs.find((p) => p.id === rec.packId);
  const exercises = pack?.kind === 'assignment' ? (pack as AssignmentPackDoc).content.exercises : [];
  const pages = rec.pages ?? [];
  return pages.flatMap((pg) => {
    const tutorMsgs = rec.messages.filter((m) => m.role === 'tutor' && tutorSteps(m.reply?.sheet) > 0 && (m.pageId ?? m.exerciseId ?? 'course') === pg.id);
    if (!pg.entries.length && !pg.strokes.length && !tutorMsgs.length) return [];
    const work = studentLines(pg)
      .map((l) => l.text)
      .join('\n');
    const check = [...rec.messages].reverse().find((m) => m.role === 'tutor' && m.reply?.sheet?.annotations?.length && (m.pageId ?? m.exerciseId) === pg.id);
    const ex = exercises.find((e) => e.id === pg.exerciseId);
    return [
      {
        course: cls.cls.name,
        teacher: cls.cls.teacherName,
        title: ex ? ex.title : `${pack?.title ?? 'Notes'} · ${pg.name}`,
        date: rec.updatedAt,
        page: pg,
        tutors: tutorMsgs.map((m) => ({ msgId: m.id, ts: m.ts, sheet: m.reply!.sheet!, revealed: Math.min(rec.revealed?.[m.id] ?? 1, tutorSteps(m.reply?.sheet)) })),
        marks: check && check.workSnapshot === work ? check.reply!.sheet!.annotations! : [],
      },
    ];
  });
}

/** The rows of a page as they stand, nothing animated. */
function staticRows(page: BoardPage, tutors: TutorBlock[], marks: Annotation[]): PaperRow[] {
  const lines = studentLines(page);
  const numOf = new Map(lines.map((l, i) => [l.id, i + 1]));
  const byLine = new Map<number, Annotation[]>();
  for (const a of marks) byLine.set(a.studentLine, [...(byLine.get(a.studentLine) ?? []), a]);
  const items: { ts: number; rows: PaperRow[] }[] = page.entries.map((e, i) => {
    const ts = e.ts ?? i;
    const num = numOf.get(e.id);
    const m = num ? byLine.get(num) : undefined;
    const minRow = inkEndRow(page.strokes, ts);
    return { ts, rows: [e.ink ? { id: e.id, type: 'ink', ink: e.ink, num, marks: m, minRow } : { id: e.id, type: 'text', who: 'student', text: e.text ?? '', num, marks: m, minRow }] };
  });
  for (const t of tutors) {
    const rows: PaperRow[] = [];
    let step = 0;
    if (t.sheet.figure) {
      if (step < t.revealed) rows.push({ id: `${t.msgId}:fig`, type: 'figure', figure: t.sheet.figure });
      step++;
    }
    t.sheet.lines.forEach((l, j) => {
      if (step < t.revealed) rows.push({ id: `${t.msgId}:${j}`, type: 'text', who: 'tutor', text: plainMath(l.text), note: l.kind === 'note' });
      step++;
    });
    if (rows.length) {
      rows[0] = { ...rows[0], minRow: inkEndRow(page.strokes, t.ts) };
      items.push({ ts: t.ts, rows });
    }
  }
  return items.sort((a, b) => a.ts - b.ts).flatMap((i) => i.rows);
}

function PrintSheet({ p }: { p: PrintPage }) {
  const lines = studentLines(p.page);
  const numOf = new Map(lines.map((l, i) => [l.id, i + 1]));
  const bands = lines.flatMap((l) => (l.kind === 'band' ? [{ band: l.band, num: numOf.get(l.id) ?? 0, marks: p.marks.filter((a) => a.studentLine === numOf.get(l.id)) }] : []));
  return (
    <section className="print-page">
      <header className="print-page__head">
        <LogoMark size={22} />
        <span className="print-page__brand">Kalima</span>
        <span className="print-page__course">
          {p.course} · {p.teacher}
        </span>
        <span className="grow" />
        <span className="print-page__date">{dateText(p.date)}</span>
      </header>
      <h2 className="print-page__title">{p.title}</h2>
      <Sheet
        title={p.page.name}
        rows={staticRows(p.page, p.tutors, p.marks)}
        runKey="print"
        paper={p.page.paper}
        inkEnd={inkEndRow(p.page.strokes)}
        layer={(n) => (
          <InkLayer
            rows={n}
            strokes={p.page.strokes}
            tool="type"
            pen={{ color: 'ink', width: 2.6 }}
            highlighter={{ color: 'yellow', width: 16 }}
            eraseMode="stroke"
            eraseHighlighterOnly={false}
            scribble={false}
            straightenOn={false}
            onStrokes={() => {}}
            onEraseRow={() => {}}
            bands={bands}
            selection={[]}
            onSelect={() => {}}
          />
        )}
      />
      <footer className="print-page__foot">Written with Kalima</footer>
    </section>
  );
}

function Cover({ c }: { c: PrintCover }) {
  return (
    <section className="print-page print-cover">
      <LogoMark size={56} />
      <h1>{c.course}</h1>
      <p className="print-cover__teacher">{c.teacher}</p>
      <p className="print-cover__dates">
        {dateText(c.from)}
        {c.to - c.from > 86_400_000 ? ` to ${dateText(c.to)}` : ''}
      </p>
      <p className="print-cover__count">
        {c.pages} page{c.pages === 1 ? '' : 's'} of my notebook
      </p>
      <footer className="print-page__foot">Written with Kalima</footer>
    </section>
  );
}

export function PrintView({ pages, cover }: { pages: PrintPage[]; cover?: PrintCover }) {
  return (
    <div className="print-view" translate="no">
      {cover && <Cover c={cover} />}
      {pages.map((p, i) => (
        <PrintSheet key={`${p.page.id}:${i}`} p={p} />
      ))}
    </div>
  );
}

let mounted: { root: Root; el: HTMLElement; theme?: string } | null = null;

/** Removes the print view and gives the page its theme back. */
export function closePrint() {
  if (!mounted) return;
  mounted.root.unmount();
  mounted.el.remove();
  if (mounted.theme) document.documentElement.dataset.theme = mounted.theme;
  document.documentElement.classList.remove('is-printing');
  mounted = null;
}

/**
 * Draws the pages into the print view and opens the print dialog. `open: false` only draws
 * them (used for the screenshot of the print view).
 */
export async function printPages(pages: PrintPage[], cover?: PrintCover, open = true): Promise<void> {
  closePrint();
  const el = document.createElement('div');
  el.className = 'print-root';
  document.body.appendChild(el);
  const root = createRoot(el);
  // Always printed in the light theme.
  const theme = document.documentElement.dataset.theme;
  document.documentElement.dataset.theme = 'light';
  document.documentElement.classList.add('is-printing');
  mounted = { root, el, theme };
  flushSync(() => root.render(<PrintView pages={pages} cover={cover} />));
  await document.fonts?.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (!open) return;
  window.addEventListener('afterprint', closePrint, { once: true });
  window.print();
}
