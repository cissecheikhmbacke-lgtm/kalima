/*
  Tabs.tsx: the notebook tabs on top of the board (Journée Notebook, N5).

  One page per exercise by default ("Exercise 1", "Exercise 2"...), plus pages the student
  adds with "+" and a "Draft" page for rough work, made on demand. Each page has its own
  strokes, typed lines, tutor lines and paper. The tutor writes on the page of the exercise it
  is helping with.

  Rename: double-click a tab, or its menu (the small chevron on the open tab). Delete: from the
  menu, with a confirm step (an exercise page cannot be deleted, only renamed: it comes back
  with its exercise). Reorder: drag a tab, or Alt + arrow keys on a focused tab. On phones the
  row scrolls sideways.
*/
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { cx } from '../components';

export type TabInfo = { id: string; name: string; kind: 'exercise' | 'page' | 'draft' };

type Props = {
  tabs: TabInfo[];
  active: string;
  onSelect: (id: string) => void;
  onAdd: (kind: 'page' | 'draft') => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onReorder: (ids: string[]) => void;
  /** "Download page": prints this page as a PDF (N7). */
  onDownload?: (id: string) => void;
};

export function NotebookTabs({ tabs, active, onSelect, onAdd, onRename, onDelete, onReorder, onDownload }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  // The row scrolls sideways, so the menu is placed on the page (fixed), under its chevron.
  const [menuAt, setMenuAt] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const hasDraft = tabs.some((t) => t.kind === 'draft');

  useEffect(() => {
    if (!menu && !adding) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.('.ntabs__menu, .ntabs__chev, .ntabs__add')) {
        setMenu(null);
        setAdding(false);
        setConfirm(false);
      }
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(null);
        setAdding(false);
        setConfirm(false);
      }
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [menu, adding]);

  // Keep the open tab in view when the row scrolls (phones).
  useEffect(() => {
    // Only the row scrolls (scrollIntoView would also move the panels around it).
    const row = wrap.current;
    const tab = row?.querySelector<HTMLElement>('.ntab.is-on');
    if (!row || !tab) return;
    if (tab.offsetLeft < row.scrollLeft) row.scrollLeft = tab.offsetLeft - 8;
    else if (tab.offsetLeft + tab.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = tab.offsetLeft + tab.offsetWidth - row.clientWidth + 8;
  }, [active]);

  const move = (id: string, to: number) => {
    const ids = tabs.map((t) => t.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
    onReorder(ids);
  };
  const onTabKey = (e: KeyboardEvent, i: number) => {
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      move(tabs[i].id, i + (e.key === 'ArrowLeft' ? -1 : 1));
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const j = (i + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
      onSelect(tabs[j].id);
      requestAnimationFrame(() => wrap.current?.querySelectorAll<HTMLElement>('.ntab__btn')[j]?.focus());
    } else if (e.key === 'F2') {
      e.preventDefault();
      setEditing(tabs[i].id);
    }
  };

  return (
    <div className="ntabs" data-testid="notebook-tabs">
      <div className="ntabs__row" role="tablist" aria-label="Notebook pages" ref={wrap}>
        {tabs.map((t, i) => {
          const on = t.id === active;
          return (
            <div
              key={t.id}
              className={cx('ntab', on && 'is-on', over === t.id && 'is-over', t.kind === 'draft' && 'ntab--draft')}
              draggable={editing !== t.id}
              onDragStart={(e) => {
                drag.current = t.id;
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', t.id);
              }}
              onDragOver={(e) => {
                if (!drag.current || drag.current === t.id) return;
                e.preventDefault();
                setOver(t.id);
              }}
              onDragLeave={() => setOver((o) => (o === t.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                if (drag.current && drag.current !== t.id) move(drag.current, i);
                drag.current = null;
              }}
              onDragEnd={() => {
                drag.current = null;
                setOver(null);
              }}
            >
              {editing === t.id ? (
                <input
                  className="ntab__edit"
                  defaultValue={t.name}
                  autoFocus
                  maxLength={32}
                  aria-label="Page name"
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    const v = e.currentTarget.value.trim();
                    if (v && v !== t.name) onRename(t.id, v);
                    setEditing(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      e.currentTarget.value = t.name;
                      e.currentTarget.blur();
                    }
                  }}
                  data-testid="tab-rename"
                />
              ) : (
                <button
                  type="button"
                  role="tab"
                  aria-selected={on}
                  tabIndex={on ? 0 : -1}
                  className="ntab__btn"
                  onClick={() => onSelect(t.id)}
                  onDoubleClick={() => setEditing(t.id)}
                  onKeyDown={(e) => onTabKey(e, i)}
                  title={`${t.name}. Double-click to rename, drag to move.`}
                  data-testid={`tab-${i + 1}`}
                >
                  {t.name}
                </button>
              )}
              {on && editing !== t.id && (
                <button
                  type="button"
                  className="ntabs__chev"
                  aria-label={`Page menu: ${t.name}`}
                  aria-haspopup="menu"
                  aria-expanded={menu === t.id}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setMenuAt({ top: r.bottom + 4, left: Math.max(8, Math.min(window.innerWidth - 190, r.left - 8)) });
                    setMenu((m) => (m === t.id ? null : t.id));
                    setConfirm(false);
                  }}
                  data-testid="tab-menu"
                >
                  <ChevronDown size={13} aria-hidden />
                </button>
              )}
              {menu === t.id && (
                <div className="ntabs__menu" role="menu" aria-label={`Page ${t.name}`} style={{ position: 'fixed', top: menuAt.top, left: menuAt.left }}>
                  {confirm ? (
                    <>
                      <p className="ntabs__confirm">Delete “{t.name}” and everything on it?</p>
                      <button type="button" role="menuitem" className="ntabs__item is-danger" onClick={() => (setMenu(null), setConfirm(false), onDelete(t.id))} data-testid="tab-delete-confirm">
                        Delete
                      </button>
                      <button type="button" role="menuitem" className="ntabs__item" onClick={() => setConfirm(false)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" role="menuitem" className="ntabs__item" onClick={() => (setMenu(null), setEditing(t.id))}>
                        Rename
                      </button>
                      {onDownload && (
                        <button type="button" role="menuitem" className="ntabs__item" onClick={() => (setMenu(null), onDownload(t.id))} data-testid="tab-download">
                          Download page (PDF)
                        </button>
                      )}
                      <button type="button" role="menuitem" className="ntabs__item" disabled={i === 0} onClick={() => (setMenu(null), move(t.id, i - 1))}>
                        Move left
                      </button>
                      <button type="button" role="menuitem" className="ntabs__item" disabled={i === tabs.length - 1} onClick={() => (setMenu(null), move(t.id, i + 1))}>
                        Move right
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="ntabs__item is-danger"
                        disabled={t.kind === 'exercise'}
                        title={t.kind === 'exercise' ? 'An exercise page stays with its exercise' : undefined}
                        onClick={() => setConfirm(true)}
                        data-testid="tab-delete"
                      >
                        Delete…
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="ntabs__addwrap">
        <button type="button" className="ntabs__add" aria-label="Add a page" aria-haspopup="menu" aria-expanded={adding} onClick={() => setAdding((a) => !a)} data-testid="tab-add">
          <Plus size={15} aria-hidden />
        </button>
        {adding && (
          <div className="ntabs__menu ntabs__menu--right" role="menu" aria-label="Add a page">
            <button type="button" role="menuitem" className="ntabs__item" onClick={() => (setAdding(false), onAdd('page'))} data-testid="tab-add-page">
              New page
            </button>
            <button
              type="button"
              role="menuitem"
              className="ntabs__item"
              onClick={() => (setAdding(false), onAdd('draft'))}
              data-testid="tab-add-draft"
            >
              {hasDraft ? 'Open the Draft page' : 'Draft page'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
