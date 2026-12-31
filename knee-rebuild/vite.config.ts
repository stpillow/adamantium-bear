import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

/**
 * The web app's policy is a Vercel header, which a bundled app never sees, so the page carries it.
 * `capacitor://localhost` is the page's own address in the iPhone app, named beside 'self' so
 * nothing rests on how WebKit reads 'self' for a scheme that isn't http. The sources are vercel.json's,
 * directive for directive; e2e/ios.spec.ts fails when the two part.
 */
function iosContentSecurityPolicy(): Plugin {
  const own = "'self' capacitor://localhost"
  const content = `default-src ${own}; script-src ${own}; style-src ${own}; img-src ${own} data:; font-src ${own}; connect-src ${own}; object-src 'none'; base-uri 'self'; form-action 'self'`
  return {
    name: 'knee-ios-csp',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }],
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // `--mode ios` is the build the iPhone app bundles (docs/ios-app.md): the same app, in its own folder.
  build: { outDir: mode === 'ios' ? 'dist-ios' : 'dist' },
  plugins: [
    ...(mode === 'ios' ? [iosContentSecurityPolicy()] : []),
    react(),
    tailwindcss(),
    VitePWA({
      // The iPhone app carries its files with it and updates as an app: no service worker, no update prompt.
      disable: mode === 'ios',
      // 'prompt' rather than 'autoUpdate': a deploy landing mid-set must never reload the page.
      registerType: 'prompt',
      // globPatterns below already precaches every icon in public/ and the plugin adds the manifest;
      // listing them again here put each in the precache twice (PWA audit, docs/pwa-audit.md).
      includeManifestIcons: false,
      manifest: {
        // The installed app's identity, stated: '/' is the id Chromium already took from start_url, so
        // nothing installed changes, and a later start_url can't fork the home-screen app (PWA audit, finding 8).
        id: '/',
        name: 'Knee Rebuild',
        short_name: 'Knee',
        description: 'What to do today, what happened, what the knee said, what comes next.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#001A57',
        theme_color: '#001A57',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Offline-first: everything the shell needs is precached on first visit, fonts included.
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico}'],
        navigateFallback: '/index.html',
        // The Strava function's redirects are page loads: the service worker must let them reach the server.
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'api/**/*.test.ts', 'scripts/**/*.test.ts'],
    // The guards (src/rules/guard.test.ts, src/db/dumbbellMax.guard.test.ts) glob the sources; a
    // cached transform keeps the old list, so a file added since the last run would pass them.
    fsModuleCache: false,
  },
}))
