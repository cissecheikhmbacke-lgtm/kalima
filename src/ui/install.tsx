/*
  install.tsx: "Install app". Kalima is a PWA (vite-plugin-pwa); this makes installing it
  visible, to show it runs as an app on computers and phones.

  Chrome fires `beforeinstallprompt` once, early, when the app can be installed. main.tsx calls
  captureInstallPrompt() before React renders so the event is never missed; it is kept and
  replayed by prompt() when the button is clicked. The button shows only while that event is
  in hand, and never inside the installed app (display-mode: standalone) or after
  `appinstalled`.
*/
import { useSyncExternalStore } from 'react';
import { Download } from 'lucide-react';
import { cx } from './components';

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let deferred: InstallPromptEvent | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

const standalone = () =>
  typeof matchMedia === 'function' && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches);

export function captureInstallPrompt() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // our own button replaces the mini-infobar
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    emit();
  });
  if (typeof matchMedia === 'function') matchMedia('(display-mode: standalone)').addEventListener?.('change', emit);
}

function subscribe(f: () => void) {
  subs.add(f);
  return () => subs.delete(f);
}

export function useCanInstall(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => Boolean(deferred) && !standalone(),
    () => false,
  );
}

export async function promptInstall(): Promise<void> {
  const e = deferred;
  if (!e) return;
  await e.prompt();
  const choice = await e.userChoice.catch(() => null);
  // The event can be used once; an accepted prompt also ends with `appinstalled`.
  if (choice?.outcome === 'accepted') deferred = null;
  emit();
}

/** "Install app", shown only when Chrome says the app can be installed. */
export function InstallButton({ className, onDone }: { className?: string; onDone?: () => void }) {
  const can = useCanInstall();
  if (!can) return null;
  return (
    <button
      type="button"
      className={cx('install-btn', className)}
      onClick={() => {
        onDone?.();
        void promptInstall();
      }}
      data-testid="install-app"
    >
      <Download size={15} aria-hidden /> Install app
    </button>
  );
}
