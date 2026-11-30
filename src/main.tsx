/*
  main.tsx: the entry point. Loads the design tokens, starts the outbox sync and mounts
  the React app. In development it also exposes a few data functions on window.__kalima
  so Playwright tests can drive the data layer directly.
*/
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/tokens.css';
import './ui/base.css';
import './ui/app.css';
import './ui/shell.css';
import './ui/session.css';
import './ui/teacher.css';
import { App } from './app/App';
import { startSync } from './data/sync';
import { registerSW } from 'virtual:pwa-register';
import { captureInstallPrompt } from './ui/install';
import { startTheme } from './ui/theme';

// The service worker (vite-plugin-pwa, autoUpdate): when a new deploy's worker takes control,
// the page reloads once so the student never runs an old cached build. A no-op in dev.
registerSW({ immediate: true });
// Keep Chrome's install prompt for the "Install app" buttons (it fires once, early).
captureInstallPrompt();
// Light or dark (index.html already set it before this script ran); follows the system until a choice is made.
startTheme();

startSync();

if (import.meta.env.DEV) {
  void Promise.all([import('./data/sync'), import('./data/db'), import('./ai/tutor'), import('./demo'), import('./domain/effortGate')]).then(
    ([sync, local, tutor, demo, gate]) => {
      (window as unknown as { __kalima: unknown }).__kalima = { ...sync, db: local.db, tutor, demo, gate };
    },
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
