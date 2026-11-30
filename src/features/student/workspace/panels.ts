/*
  panels.ts: which workspace panels are open on a wide screen (A4, A6).

  The sidebar plus at most two of Chat, Board and Document. `open` lists the open panels from
  the one used least recently to the one used last: opening a third panel closes the first
  one in the list (by default the Chat, since the Board was opened after it). A panel is
  "used" when it is opened or when the student clicks or types in it. One panel always stays.
  On the screen they sit in a fixed order, left to right: Chat, Document, Board.
*/
export type PanelId = 'chat' | 'doc' | 'board';
export const PANEL_ORDER: PanelId[] = ['chat', 'doc', 'board'];
export const PANEL_MIN: Record<PanelId, number> = { chat: 380, doc: 360, board: 360 };
export const PANEL_NAME: Record<PanelId, string> = { chat: 'chat', doc: 'document', board: 'board' };

export function openPanel(open: PanelId[], id: PanelId, max = 2): PanelId[] {
  const next = [...open.filter((p) => p !== id), id];
  return next.slice(Math.max(0, next.length - max));
}

export function closePanel(open: PanelId[], id: PanelId): PanelId[] {
  const next = open.filter((p) => p !== id);
  if (next.length) return next;
  // Never an empty workspace: closing the last panel brings back the chat (or the board).
  return [id === 'chat' ? 'board' : 'chat'];
}

/** The student used a panel: it moves to the end (the last one to be closed). */
export function touchPanel(open: PanelId[], id: PanelId): PanelId[] {
  if (!open.includes(id) || open[open.length - 1] === id) return open;
  return [...open.filter((p) => p !== id), id];
}

export function togglePanel(open: PanelId[], id: PanelId, max = 2): PanelId[] {
  return open.includes(id) ? closePanel(open, id) : openPanel(open, id, max);
}

/** The open panels in screen order. */
export const onScreen = (open: PanelId[]) => PANEL_ORDER.filter((p) => open.includes(p));
