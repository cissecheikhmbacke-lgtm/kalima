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
        description: 'Hints, not answers. Even offline. The AI tutor a teacher can trust in class.',
        theme_color: '#0A1628',
        background_color: '#FFFFFF',
        display: 'standalone',
        start_url: '/',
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
        globIgnores: ['**/pdf.worker*'],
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
