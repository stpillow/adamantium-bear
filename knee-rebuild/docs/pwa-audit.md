# PWA audit (M6)

Nov 2, 2026, on `claude/epic-meitner-0dmkbq` at `bf41382` (the Program screen included) plus this audit's two changes to `vite.config.ts` (findings 1 and 8). Two halves, as `docs/m6-brief.md` section 4 asks: Lighthouse 11 for the PWA, performance and accessibility categories, and a manual checklist for what Lighthouse 12 dropped. The checklist is automated in `e2e/pwa.spec.ts`, so it runs again with every `npm run e2e`.

## How it was run

```bash
npm run build && npx vite preview --host 127.0.0.1 --port 4181 &
npx lighthouse@11 http://127.0.0.1:4181/ \
  --chrome-path=/opt/pw-browsers/chromium --chrome-flags="--headless=new --no-sandbox" \
  --only-categories=pwa,performance,accessibility --form-factor=mobile --view
npm run e2e        # the manual checklist (e2e/pwa.spec.ts) and the smoke test (e2e/session.spec.ts)
npm audit          # finding 10: the whole report. --omit=dev is not "what ships" (the Workbox runtime ships from devDependencies)
```

Lighthouse 11.7.1, Chromium 1243 headless, mobile form factor with Lighthouse's simulated throttling (slow 4G, 4x CPU), storage cleared before each run, so every number is a first visit. Each screen was audited by its hash route (`#/week`, `#/settings`, ...). The Session runner needs a session in storage, so it was audited from a Chromium profile with Session A started and two sets logged, with `--disable-storage-reset`.

## Lighthouse

| Category | Score | What it says |
|---|---|---|
| PWA | 100 | Installable manifest, splash screen, themed address bar, content sized to the viewport, viewport meta, maskable icon: all pass. Lighthouse's three manual items are answered under the checklist. |
| Accessibility | 100 on every screen | Today, Week, Progress, Gates, More, Morning check, Log a run, Where you train, New location, For the next program update, Program, Settings, and the Session runner mid-session. One experimental, unweighted audit flags the runner's slot list (finding 5). |
| Performance | 86, 86, 86 (three runs) | FCP 2.1 to 2.6 s, LCP 3.5 to 3.6 s, TBT 110 to 150 ms, CLS 0, Speed Index 2.1 to 2.6 s, 375 KiB transferred. The same runs before the Program screen landed read 87 to 89 with LCP 3.3 to 3.5 s. Findings 2 to 4. |

Re-checked by a second reviewer on a fresh build after finding 8's fix: Today read PWA 100, accessibility 100, performance 85 (LCP 3.5 s); the Program screen read PWA 100, accessibility 100, performance 86 (LCP 3.7 s). The one-point drop on Today is run-to-run noise in the simulated throttle, not a change.

## Manual checklist

Each row is a test in `e2e/pwa.spec.ts`, run on a pinned clock (Tuesday of week 2), so the screens don't depend on the day the suite runs. They serve `dist/` from their own small server, which mirrors `vercel.json` (its security headers, the content security policy included, its cache lifetimes and its rewrite; `docs/ci.md`, Response headers), so they can take the network away for real and change `sw.js` the way a deploy does. Every test also fails on any script error or console error, which is where a CSP refusal shows up.

| Item | How | Result |
|---|---|---|
| Manifest: id, start URL and scope `/`, name, short name, `standalone`, theme and background `#001A57` matching the `theme-color` meta | Read from the linked manifest; the id also as Chromium parses it | Pass after finding 8's fix |
| Chromium's own verdict | `Page.getAppManifest` errors and `Page.getInstallabilityErrors` over CDP | Pass: none of either |
| Icons 192 and 512 (`any`) and 512 `maskable`, plus iOS's 180 px apple-touch-icon | Each decoded in the page at its stated size | Pass. By eye, the maskable icon's KR monogram sits inside the central safe circle (its corners about 127 px from the centre against a 205 px radius) on a full-bleed navy ground |
| The precache | `sw.js` read: each file once, the page, both scripts, the stylesheet, all three font families, every icon and the manifest in it | Pass after finding 1's fix; the test fails on the old config |
| The service worker controls the page | First visit, wait for the worker to activate, reload: `navigator.serviceWorker.controller` is `/sw.js` | Pass |
| Every screen offline after a reload | Server stopped and the context offline; each of the 13 routes (the 11 a tab or More opens, plus New location and the Planet Fitness editor), opened and reloaded, screen title shown and storage read, still controlled; then every tab in the tab bar tapped; then program.md's two charts on the Program screen decoded | Pass, no request failed |
| The Session runner offline | Server stopped and the context offline on Tuesday of week 2: Start Session A, pick a load, rate pain, log set 1, reload (iOS dropping the page while the screen is locked); the runner reopens on the same `#/session/<id>` with set 2 of 3 next at the logged load | Pass, no request failed |
| Fonts offline | `document.fonts` after the offline reloads | Pass: Fraunces Variable, IBM Plex Sans and IBM Plex Mono loaded from the cache |
| Under the production CSP | Every check above | Pass: no console error, no refusal |
| The response headers (Dec 21) | Each security header's value read off the page, a script, the service worker, the manifest, an icon, an `/api` path and a 404; `Cache-Control` on a hashed script, the Workbox runtime, the page, `sw.js`, the manifest, an icon and two missing files (none kept for long); a missing `/assets/` file, a missing Workbox runtime and an unknown `/api` path are 404s, any other unknown path is the page | Pass |
| The update prompt | A byte-different `sw.js` served, the app reopened: "A new version is ready. It will not reload on its own." shows with Reload now; three seconds on, the same page is still there and the new worker still waits; Reload now reloads once and nothing waits after | Pass |
| Lighthouse's "works across browsers" | Chromium here; iOS Safari standalone is the target | Shawn's phone check (below) |
| Lighthouse's "page transitions don't feel like they block on the network" | Hash routes render from memory; one document, nothing fetched on a tap | Pass |
| Lighthouse's "each page has a URL" | Every screen has a hash route (`#/week`, `#/session/<id>`); the offline test reloads each one into the same screen | Pass |

## Findings

| # | Finding | Verdict | Status |
|---|---|---|---|
| 1 | The precache listed six files twice: the icons and the manifest, once from `includeAssets` and the plugin's manifest icons, again from `globPatterns` (23 entries for 17 files). Workbox accepts a repeat with the same revision, so nothing broke, but the service worker's list said 23 files where the build had 17 | Real, low | Fixed in `vite.config.ts`: `includeAssets` dropped and `includeManifestIcons: false`, since `globPatterns` already takes every PNG from `public/`, and `webmanifest` out of `globPatterns`, since the plugin adds the manifest itself. Test first: "the precache lists each file once" |
| 2 | First-visit LCP 3.5 s on simulated slow 4G. The entry chunk (114 KB gzipped) runs before it imports `App.tsx` (127 KB), so the two download one after the other, and the fonts are found only when the first screen renders | Real, first visit only | Tried, before the Program screen landed: a `modulepreload` for the App chunk from `index.html` (a small plugin in `vite.config.ts`). LCP moved 3.4 to 3.3 s and FCP no better across three runs each way, so it was not kept. Accepted: after the first visit everything is served from the precache, and the first visit happens once |
| 3 | About 139 KiB of unused JavaScript on Today: `App.tsx` imports every screen, and since the Program screen the App chunk also carries program.md's text and its reference renderer | Real, first visit only | Logged for the owners of `src/App.tsx` and `src/screens/Program.tsx`: `lazy()` per route, or a lazy `Reference`, would trim the first paint. It saves nothing after install, because the precache downloads every chunk anyway. Not in this builder's files |
| 4 | The stylesheet blocks rendering for about 110 ms (4.7 KB gzipped) | Accepted | The first paint needs it; inlining it would repeat it in every load of `index.html` |
| 5 | `label-content-name-mismatch` (experimental, weight 0) on the Session runner's slot list: each slot's button is named by an `aria-label` ("Slot 2: Seated leg curl") that leaves out the prescription and cue its text shows, so a voice-control "tap 3 × 12–15" would not find it | Real, low (Shawn taps) | Logged for the owner of `src/screens/session/SlotList.tsx`: start the label with the visible text, or let the text be the name and add the status as visually hidden text |
| 6 | Lighthouse 11 is older than the Chromium it drives: its LCP-element and layout-shift-element gatherers error ("RootCauses ... frame_sequence") | Tooling | Accepted: those two are informational; every scored audit ran |
| 7 | `uses-long-cache-ttl` finds no cached resources | Not an app issue | `vite preview` sends no cache headers. Repeat visits are served by the service worker, not the HTTP cache. `vercel.json` gives the hashed files no long lifetime on purpose: a path's rule would ride its 404 too (`docs/ci.md`, Cache lifetimes) |
| 8 | The manifest has no `id` | Real, low | Fixed in `vite.config.ts`: `id: '/'`, which resolves to the id Chromium already took from `start_url`, so nothing installed changes and a later `start_url` can't fork the home-screen app. Test first: the manifest check asserts the id and Chromium's parsed id |
| 9 | When a deploy shows | Behavior, as designed | The browser looks for a new `sw.js` when the app is opened (a navigation), not when it returns from the background, so on the phone a deploy's prompt appears at the next launch from the home screen, never mid-set. Part of Shawn's phone check |
| 10 | `npm audit`, re-read Dec 21, 2026 (the hardening pass). It had drifted from the 10 recorded on Nov 2 to 8, two of them critical and four of them new: `vite` 8.3.5 itself, critical, remote code execution and file read through the dev server when it is exposed to the network with `--host` or `server.host` ([GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7), 8.3.0 to 8.3.6, fixed in 8.3.7); `cross-spawn` 7.0.6, critical, three Windows-only command and argument injections ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f)), reached only through `glob`'s command-line helper; `semver` 6.3.1, ReDoS in range parsing ([GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)), Babel inside `workbox-build`; `terser` 5.51.2, an input source map's `sourcesContent` leaking ([GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44)), which minifies `sw.js`. Those four are fixed: `vite` 8.3.8 (the patch line, with `rolldown` 1.2.19), `cross-spawn` 7.1.2, `semver` 6.3.2, `terser` 5.51.4, by `npm install -D vite@8.3.8` and `npm audit fix`, lockfile only beyond the one range in `package.json`. What remains is 4, all moderate, all under `vite-plugin-pwa` 2.0.0's `workbox-build` 7.4.1 (both the latest published): `glob` 11.1.0 ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) AbortSignal bypass, [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) absolute `ignore` pattern bypass), its `minimatch` 10.2.6 ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) ReDoS, [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) `escape()`), and `workbox-build` and `vite-plugin-pwa` for pulling them in | Real, build time only | Four fixed, four explained, as `docs/review-plan.md`'s security pass asks. The four left run only inside `vite build`, where `workbox-build` globs `dist/` with the patterns `vite.config.ts` gives it, no timeout signal and no untrusted pattern; none is in what the phone loads. Not `npm audit fix --force`: it would install `vite-plugin-pwa` 1.1.0, a breaking change. Upgrade `vite-plugin-pwa` once a release on a fixed `workbox-build` lands. Two cautions the Nov 2 text lacked. The dev server stays on loopback: never `npm run dev -- --host` (phone on the same Wi-Fi) on a Vite older than 8.3.7; `vite.config.ts` sets no `server.host`, and the only `--host` in the repo is `vite preview --host 127.0.0.1`. And `npm audit --omit=dev` reporting 0 is not proof that nothing vulnerable ships: `--omit` filters by dependency type, not by what the bundler emits. `workbox-window`, `workbox-core`, `workbox-precaching`, `workbox-routing` and `workbox-strategies` (7.4.1) are marked `dev` in the lockfile because they arrive through `vite-plugin-pwa`, and their code is in the build (`dist/assets/workbox-window.prod.es5-*.js`, loaded by the page, and `dist/workbox-*.js`, which `sw.js` loads). What ships is `package.json`'s `dependencies` less `@neondatabase/serverless` (server only, the bundle check proves it) plus those five; an advisory naming any of the five is a shipped one. None has one today |

## Size

The precache after finding 1: 19 entries, 1133 KiB. The entry chunk is 397 KB (114 KB gzipped), the App chunk 422 KB (127 KB gzipped), the stylesheet 18 KB, the six WOFF2 faces 168 KB, program.md's two charts 123 KB; the icons, Workbox's window script, the page and the manifest make up the rest. The WOFF fallbacks are not precached: every browser that runs the app takes WOFF2 first.

## Still for the phone (M6's done criterion, Shawn)

Install from Safari to the home screen, open it once, turn on airplane mode, and open every tab; log a full Session B on cellular with the screen locked between sets; after the next deploy, check that the prompt shows at launch and Reload now brings the new version in.
