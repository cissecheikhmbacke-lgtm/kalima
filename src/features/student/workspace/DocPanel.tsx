/*
  DocPanel.tsx: the Document panel (A6). The course material of the current exercise, to
  read next to the chat or the board: the statement and the course pack as text pages, then
  the teacher's PDF when the pack has one (pdf.js, loaded only when the panel opens).

  Page navigation (buttons and "Page 2 of 7"), zoom from 75 to 200 %, search (Enter for the
  next match, Shift+Enter for the previous one; case and accents ignored). The "From the
  course" chip of a tutor reply opens the document at the passage it comes from, marked
  like a highlighter.
*/
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, FileText, Minus, Plus, Search, X } from 'lucide-react';
import { cx } from '../../../ui/components';
import { fold, searchDoc, type CourseDoc, type DocBlock, type DocHit } from './courseDoc';

export type DocTarget = { page: number; blocks: string[]; nonce: number };

type PdfPage = { n: number; text: string; w: number; h: number; render: (canvas: HTMLCanvasElement, scale: number) => Promise<void> };

const ZOOMS = [0.75, 0.9, 1, 1.25, 1.5, 1.75, 2];

export function DocPanel({ doc, target, onClose, width }: { doc: CourseDoc; target: DocTarget | null; onClose: () => void; width?: number }) {
  const [zoom, setZoom] = useState(1);
  const [q, setQ] = useState('');
  const [hitAt, setHitAt] = useState(0);
  const [page, setPage] = useState(0);
  const [pdf, setPdf] = useState<PdfPage[] | null>(null);
  const [pdfError, setPdfError] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  // While the panel scrolls to a page it was asked for, the scroll does not change the page shown.
  const going = useRef<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // The teacher's PDF, read with pdf.js (already in the app for pack authoring).
  useEffect(() => {
    if (!doc.pdf) return;
    let alive = true;
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
        const d = await pdfjs.getDocument({ url: doc.pdf!.url }).promise;
        const out: PdfPage[] = [];
        for (let n = 1; n <= d.numPages; n++) {
          const pg = await d.getPage(n);
          const tc = await pg.getTextContent();
          const vp = pg.getViewport({ scale: 1 });
          out.push({
            n,
            text: tc.items.map((it) => ('str' in it ? it.str : '')).join(' '),
            w: vp.width,
            h: vp.height,
            render: async (canvas, scale) => {
              const dpr = window.devicePixelRatio || 1;
              const v = pg.getViewport({ scale: scale * dpr });
              canvas.width = v.width;
              canvas.height = v.height;
              await pg.render({ canvas, viewport: v }).promise;
            },
          });
        }
        if (alive) setPdf(out);
      } catch (e) {
        console.warn('[kalima] pdf', e);
        if (alive) setPdfError(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [doc.pdf]);

  const textPages = doc.pages.length;
  const total = textPages + (pdf?.length ?? 0);
  const hits: DocHit[] = useMemo(() => {
    const text = searchDoc(doc, q);
    const needle = fold(q.trim());
    const inPdf =
      needle.length >= 2 && pdf
        ? pdf.flatMap((p, i) => {
            const hay = fold(p.text);
            const out: DocHit[] = [];
            for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) out.push({ page: textPages + i, block: `pdf:${p.n}`, start: at });
            return out;
          })
        : [];
    return [...text, ...inPdf];
  }, [doc, q, pdf, textPages]);
  const hit = hits.length ? hits[Math.min(hitAt, hits.length - 1)] : null;

  const goPage = (i: number, block?: string) => {
    const box = scroller.current;
    if (!box) return;
    const n = Math.max(0, Math.min(total - 1, i));
    const el = (block && box.querySelector<HTMLElement>(`[data-block="${CSS.escape(block)}"]`)) || box.querySelector<HTMLElement>(`[data-page="${n}"]`);
    if (!el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - (block ? 60 : 8);
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches && Math.abs(top - box.scrollTop) > 2;
    going.current = smooth ? n : null;
    box.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    setPage(n);
  };

  useEffect(() => {
    const box = scroller.current;
    const end = () => (going.current = null);
    box?.addEventListener('scrollend', end);
    return () => box?.removeEventListener('scrollend', end);
  }, []);

  // Opened from a "From the course" chip or "Open as document": go to that passage.
  useEffect(() => {
    if (!target) return;
    const id = requestAnimationFrame(() => goPage(target.page, target.blocks[0]));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.nonce]);
  // A new search, or Enter: go to the current match.
  useEffect(() => {
    if (hit) goPage(hit.page, hit.block);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hit?.block, hit?.start, hit?.page]);

  // The page shown is the last one whose top is above the middle of the panel.
  const onScroll = () => {
    const box = scroller.current;
    if (!box || going.current !== null) return;
    const mid = box.getBoundingClientRect().top + box.clientHeight / 3;
    let cur = 0;
    box.querySelectorAll<HTMLElement>('[data-page]').forEach((el) => {
      if (el.getBoundingClientRect().top <= mid) cur = Number(el.dataset.page);
    });
    setPage(cur);
  };

  const zi = ZOOMS.indexOf(zoom);
  const marked = new Set(target?.blocks ?? []);

  return (
    <section
      className="docp"
      aria-label="Document"
      data-testid="doc-panel"
      style={width ? { width, flexBasis: width } : undefined}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          searchRef.current?.focus();
        }
      }}
    >
      <div className="docp__bar">
        <FileText size={16} className="docp__icon" aria-hidden />
        <h2 className="docp__title" title={doc.title}>
          {doc.title}
        </h2>
        <button type="button" className="icon-btn icon-btn--sm" aria-label="Close the document" data-tip="Close" onClick={onClose} data-testid="doc-close">
          <X size={16} aria-hidden />
        </button>
      </div>
      <div className="docp__tools">
        <label className="docp__search">
          <Search size={14} aria-hidden />
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setHitAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hits.length) {
                e.preventDefault();
                setHitAt((h) => (h + (e.shiftKey ? hits.length - 1 : 1)) % hits.length);
              } else if (e.key === 'Escape' && q) {
                e.stopPropagation();
                setQ('');
              }
            }}
            placeholder="Search"
            aria-label="Search the document"
            data-testid="doc-search"
          />
          {q.trim().length >= 2 && (
            <span className="docp__hits" aria-live="polite" data-testid="doc-hits">
              {hits.length ? `${Math.min(hitAt, hits.length - 1) + 1} / ${hits.length}` : 'No match'}
            </span>
          )}
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Previous match" disabled={!hits.length} onClick={() => setHitAt((h) => (h + hits.length - 1) % hits.length)}>
            <ChevronUp size={14} aria-hidden />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Next match" disabled={!hits.length} onClick={() => setHitAt((h) => (h + 1) % hits.length)}>
            <ChevronDown size={14} aria-hidden />
          </button>
        </label>
        <div className="docp__nav" role="group" aria-label="Pages">
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Previous page" disabled={page <= 0} onClick={() => goPage(page - 1)} data-testid="doc-prev">
            <ChevronUp size={15} aria-hidden />
          </button>
          <span className="docp__page" aria-live="polite" data-testid="doc-page">
            {page + 1} / {total}
          </span>
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Next page" disabled={page >= total - 1} onClick={() => goPage(page + 1)} data-testid="doc-next">
            <ChevronDown size={15} aria-hidden />
          </button>
        </div>
        <div className="docp__zoom" role="group" aria-label="Zoom">
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Zoom out" disabled={zi <= 0} onClick={() => setZoom(ZOOMS[zi - 1])} data-testid="doc-zoom-out">
            <Minus size={14} aria-hidden />
          </button>
          <button type="button" className="docp__zoomv" onClick={() => setZoom(1)} aria-label={`Zoom ${Math.round(zoom * 100)} %, reset`} data-testid="doc-zoom">
            {Math.round(zoom * 100)} %
          </button>
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Zoom in" disabled={zi >= ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[zi + 1])} data-testid="doc-zoom-in">
            <Plus size={14} aria-hidden />
          </button>
        </div>
      </div>
      <div
        className="docp__scroll"
        ref={scroller}
        onScroll={onScroll}
        onWheel={() => (going.current = null)}
        onPointerDown={() => (going.current = null)} style={{ ['--doc-zoom' as string]: zoom }} tabIndex={0} aria-label="Document pages">
        {doc.pages.map((pg, i) => (
          <article key={pg.id} className={cx('docp__sheet', hit?.page === i && 'is-hit')} data-page={i} aria-label={`Page ${i + 1}: ${pg.title}`}>
            {pg.blocks.map((b) => (
              <Block key={b.id} b={b} q={q} current={hit?.block === b.id ? hit.start : -1} marked={marked.has(b.id)} />
            ))}
            <span className="docp__folio" aria-hidden>
              {i + 1}
            </span>
          </article>
        ))}
        {doc.pdf && (
          <>
            <h3 className="docp__pdfh">
              <FileText size={14} aria-hidden /> {doc.pdf.title} (PDF)
            </h3>
            {pdfError && <p className="docp__note">This PDF could not be opened.</p>}
            {!pdf && !pdfError && <p className="docp__note">Opening the PDF…</p>}
            {pdf?.map((p, i) => (
              <PdfSheet key={p.n} p={p} zoom={zoom} index={textPages + i} hit={hit?.block === `pdf:${p.n}`} />
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function Block({ b, q, current, marked }: { b: DocBlock; q: string; current: number; marked: boolean }) {
  const body = highlight(b.text, q, current);
  const cls = cx('docp__b', `docp__b--${b.kind}`, marked && 'is-source');
  if (b.kind === 'h') return <h3 className={cls} data-block={b.id}>{body}</h3>;
  if (b.kind === 'code')
    return (
      <pre className={cls} data-block={b.id} translate="no">
        {body}
      </pre>
    );
  return (
    <p className={cls} data-block={b.id}>
      {b.kind === 'li' && <span aria-hidden>• </span>}
      {body}
    </p>
  );
}

/** The text with every match of `q` marked; the current match gets its own colour. */
function highlight(text: string, q: string, current: number): ReactNode {
  const needle = fold(q.trim());
  if (needle.length < 2) return text;
  const hay = fold(text);
  const out: ReactNode[] = [];
  let last = 0;
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) {
    out.push(text.slice(last, at));
    out.push(
      <mark key={at} className={cx('docp__mark', at === current && 'is-current')}>
        {text.slice(at, at + needle.length)}
      </mark>,
    );
    last = at + needle.length;
  }
  out.push(text.slice(last));
  return out;
}

function PdfSheet({ p, zoom, index, hit }: { p: PdfPage; zoom: number; index: number; hit: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scale = zoom * 0.62;
  useEffect(() => {
    if (ref.current) void p.render(ref.current, scale).catch(() => {});
  }, [p, scale]);
  return (
    <div className={cx('docp__pdf', hit && 'is-hit')} data-page={index} data-block={`pdf:${p.n}`}>
      <canvas ref={ref} style={{ width: p.w * scale, height: p.h * scale }} aria-hidden />
      {/* Screen readers get the page's text. */}
      <p className="sr-only">
        PDF page {p.n}. {p.text}
      </p>
    </div>
  );
}
