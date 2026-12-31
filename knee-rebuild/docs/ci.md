# CI, lint and supply chain

What gates a change before it merges, what each gate proves, and what is deliberately left off with the reason. Written by the Dec 21, 2026 hardening pass. `docs/review-plan.md` stays the adversarial review; this page is the machinery under its exit line.

## The workflow

`.github/workflows/knee-rebuild-ci.yml` runs on every pull request to `dev` or `main`, on every push to them, and by hand. Four jobs on `ubuntu-24.04`:

| Job | What it runs | Limit |
|---|---|---|
| `changes` | Compares the commit with its base (the pull request's base, or the commit before the push) for anything under `knee-rebuild/`, under `.github/` or in the root `.gitignore`: the app, and the root files the unit suite guards (`scripts/workflows.test.ts`, `scripts/gitignore.test.ts`), so a pull request that weakens one of those cannot pass with its guard skipped. Unknown base: it says "changed" | 3 min |
| `check` | `npm ci --ignore-scripts`, `npm run check` (typecheck, lint, the unit suite), `npm run build` (the command Vercel runs, so the bundle check is in the gate) | 10 min |
| `e2e` | `npm ci --ignore-scripts`, `npx playwright install --with-deps chromium` (the Chromium the pinned `@playwright/test` wants), `npm run e2e`. On a failure it uploads `test-results/` (traces and screenshots, which `playwright.config.ts` keeps on failure) for 7 days | 15 min |
| `gate` | Always runs; fails unless `changes` succeeded and `check` and `e2e` each succeeded or were skipped | 2 min |

`gate` is the one status to require on `dev` and `main`. There is no `paths:` filter on the workflow, on purpose: a required check that a path filter skips stays Pending for ever and would block a pull request that only touches `skills/`. The `changes` job is the filter, and a skipped job counts as passed in `gate`.

Hardening, each line held by `scripts/workflows.test.ts` (which reads the workflow files as text, there being no YAML parser among the dependencies):

- `permissions: contents: read` at the top, no job widening it. No secret is used: the e2e suite stubs `/api/auth` and the database tests run on PGlite in-process.
- Every action pinned to a full commit SHA with its version in a comment (`actions/checkout` v7.0.1, `actions/setup-node` v7.2.0, `actions/upload-artifact` v7.0.2, read with `git ls-remote --tags` on Dec 21, 2026). Dependabot's `github-actions` entry moves them.
- `persist-credentials: false` on every checkout, so the token is not left in `.git/config` for later steps.
- `pull_request`, never `pull_request_target`; the base commit reaches the script through `env`, never interpolated into it.
- `npm ci --ignore-scripts`: exactly the lockfile, and no dependency's install script runs on the runner (only esbuild and fsevents have one; tsx, Vite, oxlint and Playwright were checked to run without).
- A time limit on every job, and one run per pull request: a newer push cancels the run in progress. Pushes to `dev` and `main` each finish.
- Node is `.nvmrc`'s major, the same number `package.json`'s `engines` gives Vercel.
- `retries: 0` stays in `playwright.config.ts`: a flake shows instead of hiding.

Not in the workflow: `npm audit`. A new advisory would turn every open pull request red without a line of theirs changing; Dependabot alerts are the right channel (below), and the security pass still reads the whole report by hand.

Owner settings a session cannot make or read (the API answers 403), without which the above is advice:

1. A ruleset on `main` and `dev`: require a pull request, require the `gate` status and the `Vercel` status, block force pushes and deletions. No required reviews (one owner; the checks are the control).
2. Actions settings: default `GITHUB_TOKEN` permission read-only, and approval required for workflows on pull requests from outside collaborators (the repository is public).
3. Dependabot alerts and security updates on, secret scanning and push protection on, and `main` (or `dev`) as the default branch: today it is a Claude working branch, and Dependabot, alerts and scheduled workflows all read the default branch.

## Dependabot

`.github/dependabot.yml`, two entries, both weekly into `dev`, both waiting until a release is 7 days old:

- npm in `/knee-rebuild`: minor and patch updates in two grouped pull requests, production (what the phone and the two functions run) and development (the toolchain); a major arrives alone. `@playwright/test` takes patches only: it is pinned exactly because a minor moves the Chromium build the development machines have installed, so a minor is a hand change (bump it, `npx playwright install chromium`, run `npm run e2e`).
- github-actions in `/`: keeps the workflows' SHA pins current, one grouped pull request.

Each of its pull requests runs the gate above. It does nothing until the owner settings in the list above are made: Dependabot reads its config from the default branch and raises security updates against the default branch whatever `target-branch` says.

## What Vercel runs

`vercel.json` states it, so the repository and not the dashboard decides (Vercel's project configuration reference: `installCommand` and `buildCommand` override the Project Settings; `scripts/vercelConfig.test.ts` holds both):

- `"installCommand": "npm ci"`: exactly the lockfile. `npm install`, Vercel's default beside a `package-lock.json`, repairs a lockfile that disagrees with `package.json` instead of failing.
- `"buildCommand": "npm run build"`: the package's own script, which ends in the bundle check. A Build Command typed into the dashboard can no longer skip it.
- `"functions"`: `api/auth.ts` and `api/strava.ts`, each `"maxDuration": 30` (Vercel's "Configuring maximum duration": keys are paths or globs from the project root, `api/hello.ts` and `api/*.js` being its own examples). It is the backstop, not the limit that normally ends a request: the code ends its own calls first. A database statement stops at 8 s (`QUERY_TIMEOUT_MS`, `api/_accounts.ts`), a call to Strava at 8 s, and no call to Strava that the phone waits on is started or left running once 22 s of the request have gone, the account check's statements counted in (`REQUEST_TOTAL_MS`, `api/strava.ts`), which is under the 25 s the phone waits (`src/app/strava.ts`). The order matters for one case: a renewal rotates Strava's refresh token, and an answer that arrives after the phone stopped listening takes the new token with it, so a renewal is not started with less than one call's time left. `scripts/vercelConfig.test.ts` holds the nesting (the budget under the phone's wait, the phone's wait under the platform's cut). Two things the budget does not do. It does not cut the account check itself: up to four statements on a cold start, each with its own 8 s, can run past 22 s, and then the phone's 25 s or the platform's 30 ends the wait with nothing rotated. And the callback's code exchange keeps the 8 s per-call limit alone: it is the browser coming back from Strava, not the phone's timed request, the code is good once, and no refresh token exists yet to lose. The auth function has no request-wide limit: on a cold start with a slow database its statements in a row (two for the migration check, the account, the hourly last-seen) can pass 30 s, and the platform's cut answers; the phone gave up at 8 or 10 s and nothing rotates there. The longest honest path is a Strava import: a token refresh and at most three pages of activities. The two are named, not globbed, so the underscore files and tests beside them are not in the pattern, and a renamed function fails the build instead of losing its limit. First deploy after this: check the preview's `/api/strava?action=status` and `/api/auth?action=me` answer JSON, as `docs/review-plan.md`'s exit asks of any `api/` change.
- Node: `package.json`'s `engines.node` is `22.x`, one major, where `>=22` let the build and the two functions move to a new major on Vercel's schedule. `.nvmrc` carries the same number for CI and for `nvm use`. Moving to 24 is a two-line change (`engines`, `.nvmrc`) and a green gate. One exception while the pin is 22: the iPhone app's `npm run ios:sync` and `ios:open` call Capacitor's CLI, which refuses anything older than Node 24, so on the Mac those two run under `nvm use 24` (docs/ios-app.md); `ios:sync` asks the CLI first, so the refusal comes before the build and not after it. Nothing in CI or on Vercel calls the CLI.

## Response headers

`vercel.json` sends these; `e2e/staticServer.ts` reads the same file and serves `dist/` under them, so `e2e/pwa.spec.ts` runs every PWA check under production's policy and asserts each value; `scripts/vercelConfig.test.ts` holds the shape without a browser. The references are the OWASP Secure Headers Project and HTTP Headers cheat sheet, MDN's CSP pages, and Vite's and vite-plugin-pwa's deployment notes on caching.

On every path, the two functions' answers included:

| Header | Value | Why |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests` | Nothing inline, nothing evaluated, nothing from another origin. Dec 21 added `object-src 'none'` and `upgrade-insecure-requests` and dropped `'unsafe-inline'` from `style-src` (measured, below) |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | Two years. No `preload`: that list is a one-way door and the owner has not asked for it |
| `X-Content-Type-Options` | `nosniff` | |
| `X-Frame-Options` | `DENY` | Says what `frame-ancestors 'none'` says, for anything that reads only the older header |
| `Referrer-Policy` | `no-referrer` | The Evidence and Strava links leave without saying where from |
| `Cross-Origin-Opener-Policy` | `same-origin` | No other origin holds a handle on the app's window |
| `Cross-Origin-Resource-Policy` | `same-origin` | No other origin embeds its files or reads a function's answer |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), accelerometer=(), gyroscope=(), magnetometer=(), payment=(), usb=(), midi=(), browsing-topics=()` | What the app never asks for. `screen-wake-lock` and `fullscreen` are left alone on purpose (a session screen may want the first). `bluetooth` is left out: Chromium on Linux does not know the feature and warned in the console on every load, and the app has no script that could ask for it under `script-src 'self'` |
| `X-Robots-Tag` | `noindex, nofollow` | A private health log is not for a search index |

Dropping `'unsafe-inline'` from `style-src`, as measured on Dec 21: the e2e suite as it stood that morning (34 tests; the specs added later in the day for the boot fallback, the crash-screen export, refused writes, the account check, update checks, the invite-code form and Strava's screen were not in that run, and none of their screens adds a style element or attribute) run once with every header above sent by both servers (the static server from `vercel.json`, and `vite preview` through a temporary `preview.headers`, not committed) and a `securitypolicyviolation` listener in every page, after a control run with `style-src 'none'` to see the listener report. The app raised no style violation on any screen: the built `index.html` has no `style` attribute and no `<style>` element, and React's `style` prop (the two Progress charts) writes through the CSSOM, which the directive does not govern. The only three style reports were the suite's own `page.addStyleTag` in `e2e/program.spec.ts`. So `style-src 'self'` stands, with no `style-src-attr` exception. One report on every page is older than this change and still there: `script-src` refusing an `eval` in the entry chunk. That is Zod 4 probing whether it may compile validators; the refusal is caught and Zod falls back, and `z.config({ jitless: true })` would stop the probe (a `src/` change, not made here).

Cache lifetimes, by path:

| Path | `Cache-Control` | Why |
|---|---|---|
| `/`, `/index.html`, `/sw.js`, `/manifest.webmanifest` | `no-cache` | Names that never change: a deploy has to be seen on the next load, which is what shows the update prompt |
| everything else (the hashed files under `/assets/`, the Workbox runtime, the icons) | Vercel's default, `public, max-age=0, must-revalidate` | No rule names them, on purpose (below) |
| `/api/*` | the functions' own `no-store` (`api/_session.ts`) | No rule here names `/api` |

No year-long `immutable` on the hashed files, though their names say what is in them. A `vercel.json` header rule is keyed on the request's path, not on what answers it, so the same lifetime would ride a 404 for a name the live deploy does not have (a first load or a worker install racing a deploy). If that name comes back (Instant Rollback, a revert), the phone still holds "not found" for it for a year, the new worker's install fails there, and the only cure on an installed iOS app is clearing its data, which is the log. The first cut of this file had those two rules; the review pass removed them (`docs/review-plan.md`, M-H1). Nothing is lost that matters: repeat loads are served by the service worker's precache, and a revalidation is one conditional request answered 304.

The SPA rewrite is `/((?!api/|assets/|workbox-[0-9a-f]{8}\.js$).*)` to `/index.html`. Before Dec 21 it left out only `api/`, so a script name from the previous deploy (a tab left open across one) was answered `200 text/html`: the browser refused the page as a module and the screen stayed blank. A missing `/assets/` file or Workbox runtime is now a real 404, which the app can see and act on. The source compiles under Vercel's own `@vercel/routing-utils` and was tried against each path there.

## The lint gate

`npm run lint` is `oxlint --deny-warnings` with `.oxlintrc.json`. Before Dec 21 it was bare `oxlint`, which reports its default rules as warnings and exits 0, so the lint step of `npm run check` could not fail. `scripts/lintGate.test.ts` holds the gate: it lints small fixtures with the script's own flags and the project's config and expects a non-zero exit and the rule named.

What is on, all at `error`:

- oxlint's `correctness` category for the plugins `typescript`, `unicorn`, `oxc` (its three defaults, listed because the `plugins` key replaces the default set), `react` and `jsx-a11y`.
- By name: `react/rules-of-hooks`, `react/exhaustive-deps`, `react/jsx-key`.

What is off, and why. JSON has no comments, so the reasons live here.

| Rule | Why off | Sites that fire today |
|---|---|---|
| `react/react-in-jsx-scope` | The automatic JSX runtime (`"jsx": "react-jsx"`) needs no import | every component |
| `jsx-a11y/prefer-tag-over-role` | Style, not correctness: the `status` and `radio` roles are deliberate and the e2e suite finds controls by them | 43 |
| `react/set-state-in-effect` | Real questions, one task each, not a bulk silence | `src/components/RestTimer.tsx:13`, `src/screens/LocationEditor.tsx:209`, `src/screens/SessionRunner.tsx:253`, `src/screens/Today.tsx:174`, `src/screens/Welcome.tsx:79` and `:136` |
| `react/purity` | One documented read of the clock during render, four false positives (clock reads inside event handlers) | `src/app/today.ts:13` (intentional, says so in the file); false positives at `src/screens/Gates.tsx:183`, `:210`, `src/screens/program/AddedExercises.tsx:54`, `src/screens/AppleHealth.tsx:91` |
| `react/refs` | One write to a ref during render, which React's `useRef` reference says not to do | `src/screens/program/SlotEditor.tsx:75` |
| `react/immutability` | One site, reported twice | `src/screens/Gates.tsx:703` |
| `jsx-a11y/no-noninteractive-element-interactions`, `jsx-a11y/no-noninteractive-tabindex` | Key handlers and `tabIndex` on the chart frame; an accessibility decision, not a lint one | `src/screens/progress/ChartFrame.tsx:84`, `:88` |

Two overrides, each for one known site:

- `e2e/**` turns `react/rules-of-hooks` off: Playwright's fixture callback is named `use` (`e2e/fixtures.ts:23`), which the rule reads as a hook.
- `src/screens/Gates.tsx` turns `react/exhaustive-deps` off: line 578 passes `[value === null]` as a dependency array, on purpose (move focus when the field opens or closes). The cost is that a missing dependency elsewhere in that one file goes unreported until the line is rewritten to a named value; the override goes then.

Each "off" row is a task for the owner of the file named: fix the site or keep it with an inline `oxlint-disable-next-line` and a reason, then turn the rule back on. Seventeen sites in all (counted Dec 31 with the iPhone app merged in).

Not enabled, and it needs the owner's yes because it is a new devDependency: type-aware linting (`oxlint-tsgolint`, for `typescript/no-floating-promises`). `src/` fires promises and forgets them with `void` in many places, 11 of them `void write(...)` in the Session runner; a rejected promise there is a lost log line, and only a type-aware rule can see it.

## TypeScript

`noImplicitReturns` and `noUncheckedSideEffectImports` are on in all three projects (app, node, e2e); both produced 0 errors when added. `exactOptionalPropertyTypes` is not: 16 errors, each a judgment about `undefined` against "absent" in a stored shape.
