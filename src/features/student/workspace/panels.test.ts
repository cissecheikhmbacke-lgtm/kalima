import { describe, expect, it } from 'vitest';
import { closePanel, onScreen, openPanel, togglePanel, touchPanel } from './panels';

describe('workspace panels (A4, A6)', () => {
  it('keeps at most two panels, closing the one used least recently (the chat by default)', () => {
    expect(openPanel(['chat', 'board'], 'doc')).toEqual(['board', 'doc']);
    expect(openPanel(touchPanel(['chat', 'board'], 'chat'), 'doc')).toEqual(['chat', 'doc']);
    expect(onScreen(['board', 'doc'])).toEqual(['doc', 'board']);
  });
  it('never leaves the workspace empty', () => {
    expect(closePanel(['board'], 'board')).toEqual(['chat']);
    expect(closePanel(['chat'], 'chat')).toEqual(['board']);
    expect(closePanel(['chat', 'board'], 'chat')).toEqual(['board']);
  });
  it('toggles, and one panel at a time on a phone', () => {
    expect(togglePanel(['chat', 'board'], 'board')).toEqual(['chat']);
    expect(togglePanel(['chat'], 'doc', 1)).toEqual(['doc']);
  });
});
