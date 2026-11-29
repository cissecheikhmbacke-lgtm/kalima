/*
  device.ts: what this browser can do with Gemini Nano, as a small observable store.

  It asks Chrome directly (the global `LanguageModel` of the Prompt API):
    - is the API present at all?            (Chrome 138+ desktop; not Firefox/Safari)
    - LanguageModel.availability(options):   "unavailable" | "downloadable" | "downloading" | "available"
  The options are the same English-text options the tutor uses, because availability
  depends on them (an unsupported language alone makes the model "unavailable").

  The download itself goes through the Firebase SDK: model.initializeDeviceModel(onProgress).
  Chrome requires a user gesture for it, so it is only called from a button click.
*/
import { useSyncExternalStore } from 'react';
import { DEVICE_CREATE_OPTIONS, deviceSetupModel } from './models';

export type DeviceAvailability =
  | 'checking'
  | 'no-api'
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'available';

export type DeviceState = {
  availability: DeviceAvailability;
  progress: number | null; // 0..1 while downloading
  online: boolean;
  browser: string;
  chromeVersion: number | null;
  error: string | null;
};

type LanguageModelGlobal = {
  availability: (opts?: unknown) => Promise<string>;
};

let state: DeviceState = {
  availability: 'checking',
  progress: null,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  browser: '',
  chromeVersion: null,
  error: null,
};
const listeners = new Set<() => void>();
function set(patch: Partial<DeviceState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function readBrowser(): { browser: string; chromeVersion: number | null } {
  if (typeof navigator === 'undefined') return { browser: 'unknown', chromeVersion: null };
  const uad = (navigator as Navigator & { userAgentData?: { brands: Array<{ brand: string; version: string }> } })
    .userAgentData;
  const chrome = uad?.brands.find((b) => b.brand === 'Google Chrome');
  if (chrome) return { browser: `Chrome ${chrome.version}`, chromeVersion: Number(chrome.version) };
  const edge = uad?.brands.find((b) => b.brand === 'Microsoft Edge');
  if (edge) return { browser: `Edge ${edge.version}`, chromeVersion: null };
  const m = navigator.userAgent.match(/(Firefox|Safari|Chrome)\/(\d+)/);
  return { browser: m ? `${m[1]} ${m[2]}` : 'Unknown browser', chromeVersion: null };
}

function languageModel(): LanguageModelGlobal | null {
  const lm = (globalThis as unknown as { LanguageModel?: LanguageModelGlobal }).LanguageModel;
  return lm && typeof lm.availability === 'function' ? lm : null;
}

export async function refreshDevice(): Promise<DeviceState> {
  const info = readBrowser();
  const lm = languageModel();
  if (!lm) {
    set({ ...info, availability: 'no-api' });
    return state;
  }
  try {
    const a = (await lm.availability(DEVICE_CREATE_OPTIONS)) as DeviceAvailability;
    // Keep our own "downloading" state (with progress) while a download we started runs.
    const next = state.progress !== null && a !== 'available' ? 'downloading' : a;
    set({ ...info, availability: next, error: null });
  } catch (e) {
    set({ ...info, availability: 'unavailable', error: (e as Error).message });
  }
  return state;
}

/** Starts (or joins) the Gemini Nano download. Must be called from a click handler. */
export async function downloadDeviceModel(): Promise<void> {
  set({ availability: 'downloading', progress: state.progress ?? 0, error: null });
  try {
    await deviceSetupModel().initializeDeviceModel((p) => set({ progress: p, availability: 'downloading' }));
    set({ progress: null });
    await refreshDevice();
  } catch (e) {
    set({ progress: null, error: (e as Error).message });
    await refreshDevice();
  }
}

let started = false;
function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  void refreshDevice();
  window.addEventListener('online', () => set({ online: true }));
  window.addEventListener('offline', () => set({ online: false }));
  // Chrome can finish a download on its own (or the user can do it in another tab).
  setInterval(() => {
    if (state.availability !== 'available' && state.availability !== 'no-api') void refreshDevice();
  }, 15000);
}

function subscribe(l: () => void) {
  start();
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useDevice(): DeviceState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export function getDeviceState(): DeviceState {
  start();
  return state;
}

/** True when a tutor call would run on this device right now. */
export function deviceReady(s: DeviceState = state): boolean {
  return s.availability === 'available';
}
