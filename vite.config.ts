// Vite config: React + the PWA plugin. The service worker precaches the app shell,
// fonts and icons so the app loads with the network off after one visit (spec 4.7).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // A new deploy must win on the next load: the new worker skips waiting, claims the open
      // pages, and main.tsx reloads once it takes control (registerSW, autoUpdate). Without
      // this, a first visit to /demo after a deploy showed the old build's "This page doesn't exist".
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['fonts/*.woff2', 'brand/*', 'favicon.svg'],
      manifest: {
        name: 'Kalima',
        short_name: 'Kalima',
        id: '/',
        description:
          'Kalima is the AI tutor teachers can trust in class: hints, not answers, one line at a time on a board. It runs in Chrome on the device and keeps working offline.',
        theme_color: '#0A1628',
        background_color: '#FFFFFF',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        categories: ['education'],
        // The richer install dialog: one wide and one narrow screenshot of the workspace.
        screenshots: [
          { src: '/screenshots/workspace-wide.png', sizes: '1440x900', type: 'image/png', form_factor: 'wide', label: 'The Kalima workspace: the tutor writes one line at a time on the board' },
          { src: '/screenshots/workspace-narrow.png', sizes: '390x844', type: 'image/png', form_factor: 'narrow', label: 'Kalima on a phone: hints, not answers' },
        ],
        shortcuts: [
          { name: 'Join a class', short_name: 'Join', url: '/join', icons: [{ src: '/brand/kalima-icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Teacher', short_name: 'Teacher', url: '/teach', icons: [{ src: '/brand/kalima-icon-192.png', sizes: '192x192', type: 'image/png' }] },
        ],
        icons: [
          { src: '/brand/kalima-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/brand/kalima-icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/brand/kalima-icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,ico,webmanifest}', 'fonts/Kalam-full.ttf'],
        // pdf.js worker is large; it is only needed by teachers (online), so skip precaching it.
        // The install-dialog screenshots are never needed offline.
        globIgnores: ['**/pdf.worker*', '**/screenshots/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/__/],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { port: 5173 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
} as never);
