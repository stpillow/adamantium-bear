/*
 * Where the app lives (M-D1, Nov 20, 2026; docs/domain-and-ios-plan.md section 2). Production moves
 * from Vercel's name for it to knee.shawnpillow.com once that address answers (`MOVE_LIVE` below). A phone's log belongs to the address that wrote
 * it (IndexedDB, local storage, cookies and the home-screen install are all per origin), so nothing
 * on the old address follows by itself: the phone carries its log across with Export JSON there and
 * the import on the new address's first screen. This decides when the old address says so.
 * Pure: the shell passes `location.hostname` and the switch in.
 */

/**
 * Whether the move is live. Off until https://knee.shawnpillow.com answers with the app (the page and
 * the manifest over HTTPS, and both functions' status checks in JSON: the plan's section 2 step 3). Until then a release cut for any other milestone ships the notice dark, so no
 * phone is sent to an address that isn't there yet. Turning it on is its own commit and its own
 * review, with host.test.ts's first case changed beside it (PROGRAM-QUESTIONS 240).
 */
export const MOVE_LIVE = false

/** The app's address from M-D1 on. */
export const HOME_HOST = 'knee.shawnpillow.com'
export const HOME_URL = `https://${HOME_HOST}`

/**
 * Addresses the app has moved off. Only production's own name, the one Shawn's home-screen app was
 * installed from: previews keep their per-branch hosts and their own test data, and Vercel's longer
 * production aliases were never installed from (PROGRAM-QUESTIONS 238).
 */
export const RETIRED_HOSTS: readonly string[] = ['knee-rebuild.vercel.app']

/**
 * The new address when the move is live and this host is one the app moved off, else null. Case and a
 * trailing dot don't matter; anything else must match exactly.
 */
export function movedTo(hostname: string, live: boolean): string | null {
  if (!live) return null
  const host = hostname.trim().toLowerCase().replace(/\.$/, '')
  return RETIRED_HOSTS.includes(host) ? HOME_HOST : null
}
