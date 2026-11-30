/*
  sheetPrefs.ts: the student's paper format (lined, 5 mm grid, plain) and writing speed.
  Kept on this device only, in localStorage inside try/catch: a private window or blocked
  storage falls back to the defaults and the choice lives in memory for the visit.
  Every Sheet on screen and the landing still life read the same value through
  useSyncExternalStore, so a change applies everywhere at once (other tabs too).
*/
import { useSyncExternalStore } from 'react';

export const PAPERS = ['lined', 'grid', 'plain'] as const;
export type Paper = (typeof PAPERS)[number];

/** Characters per second for each writing speed (spec: about 9 by default). */
export const SPEEDS = { calm: 6, normal: 9, quick: 14 } as const;
export type Speed = keyof typeof SPEEDS;

export type SheetPrefs = { paper: Paper; speed: Speed };

const KEY = 'kalima.sheet';
export const DEFAULT_SHEET_PREFS: SheetPrefs = { paper: 'lined', speed: 'normal' };

function isPaper(v: unknown): v is Paper {
  return typeof v === 'string' && (PAPERS as readonly string[]).includes(v);
}
function isSpeed(v: unknown): v is Speed {
  return typeof v === 'string' && Object.hasOwn(SPEEDS, v);
}

function load(): SheetPrefs {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
      paper: isPaper(o.paper) ? o.paper : DEFAULT_SHEET_PREFS.paper,
      speed: isSpeed(o.speed) ? o.speed : DEFAULT_SHEET_PREFS.speed,
    };
  } catch {
    return DEFAULT_SHEET_PREFS;
  }
}

let current: SheetPrefs = load();
const listeners = new Set<() => void>();

export function setSheetPrefs(patch: Partial<SheetPrefs>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage blocked: keep the choice in memory for this visit */
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    current = load();
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useSheetPrefs(): SheetPrefs {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULT_SHEET_PREFS,
  );
}

const REDUCED = '(prefers-reduced-motion: reduce)';
function subscribeMotion(listener: () => void) {
  if (typeof matchMedia !== 'function') return () => {};
  const mq = matchMedia(REDUCED);
  mq.addEventListener('change', listener);
  return () => mq.removeEventListener('change', listener);
}

/** True when the student asked the system for less motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => typeof matchMedia === 'function' && matchMedia(REDUCED).matches,
    () => false,
  );
}
