import { parseHash, type Route } from './router.ts'

/*
 * Looking for a new version while the app stays open (hardening rob-3). The browser checks for a new
 * service worker on a page load, and this app navigates by hash only: an installed app brought back
 * from the background does not load a page, so without this a deploy reached the phone only after iOS
 * happened to discard the process. Following vite-plugin-pwa's "Periodic Service Worker Updates":
 * `registration.update()` when the app comes back to the front and on a timer, about once an hour.
 *
 * This only looks. A worker it finds waits, and the prompt in App.tsx asks ("A new version is ready.
 * It will not reload on its own."); nothing here reloads the page (PLAN: a deploy landing mid-set
 * must never reload the page).
 */

/** The least time between two checks. */
export const UPDATE_CHECK_EVERY_MS = 60 * 60 * 1000
/** How often an open app asks whether a check is due; the check itself is held to `UPDATE_CHECK_EVERY_MS`. */
const TICK_MS = 5 * 60 * 1000

export interface UpdateCheckInput {
  now: number
  /** When the last check went out; registering the worker at launch is one. */
  lastCheckAt: number
  visible: boolean
  online: boolean
  /** A new worker is already being installed: there is nothing more to find yet. */
  installing: boolean
  route: Route['name']
}

/**
 * Whether to ask the server for a new service worker now. Only in front and online, at most once an
 * hour, and never on the session runner: the prompt a new worker brings is a banner at the top of the
 * page, and it must not push the page down under a thumb mid-set. A check skipped there happens on
 * the first tick or return to the front after the runner is left. A check that went out just before
 * Start can still finish on the runner; `promptShows` holds its banner until the runner is left.
 */
export function updateCheckDue({ now, lastCheckAt, visible, online, installing, route }: UpdateCheckInput): boolean {
  if (!visible || !online || installing) return false
  if (route === 'session') return false
  return now - lastCheckAt >= UPDATE_CHECK_EVERY_MS
}

/**
 * Whether the "A new version is ready" banner is on screen: with a version waiting, on every screen
 * but the session runner. A version that finished installing after Start was tapped (its check went
 * out on Today, seconds before) waits for the screen reached after the runner, where the banner
 * arrives with a navigation and moves nothing under a thumb. `runnerOnScreen` is the runner itself
 * drawn, not the route: a crashed or unopened app on a session address still shows the banner,
 * because Reload now is its way on.
 */
export function promptShows(needRefresh: boolean, runnerOnScreen: boolean): boolean {
  return needRefresh && !runnerOnScreen
}

/**
 * Starts the checks for a registered worker: on each return to the front and on a timer. Called once,
 * when the worker registers at launch. A check that fails (no network after all) is dropped; the next
 * one is tried when it is due.
 */
export function watchForUpdates(registration: ServiceWorkerRegistration): void {
  let lastCheckAt = Date.now()
  const check = (): void => {
    const now = Date.now()
    const due = updateCheckDue({
      now,
      lastCheckAt,
      visible: document.visibilityState === 'visible',
      online: navigator.onLine,
      installing: registration.installing !== null,
      route: parseHash(window.location.hash).name,
    })
    if (!due) return
    lastCheckAt = now
    registration.update().catch(() => undefined)
  }
  document.addEventListener('visibilitychange', check)
  window.setInterval(check, TICK_MS)
}

/**
 * Who asked for the reload (hardening rob-7). Activating a waiting worker hands it every open window
 * of the app at once, and the plugin's default is to reload each of them; "It will not reload on its
 * own" has to hold in a window whose Reload now was not tapped, where a reload loses an unlogged
 * draft. So each window keeps its own answer:
 *  - `tap`: Reload now was tapped here. 'activate' wakes the waiting worker, and the reload follows
 *    its takeover; 'reload' when another window already brought it in, so a plain reload is all that
 *    is left to do.
 *  - `takeover`: the new worker took control of this window. 'reload' only if this window asked.
 */
export function reloadConsent(): { tap: () => 'activate' | 'reload'; takeover: () => 'reload' | 'stay' } {
  let asked = false
  let takenOver = false
  return {
    tap: () => {
      if (takenOver) return 'reload'
      asked = true
      return 'activate'
    },
    takeover: () => {
      if (asked) return 'reload'
      takenOver = true
      return 'stay'
    },
  }
}
