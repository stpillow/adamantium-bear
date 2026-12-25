/*
 * When the iPhone app's rest alert sounds (M-N3): the same instant the timer on screen reads "Go".
 * The app hands this instant to iOS, which alerts with the screen locked; no JavaScript runs then.
 */

/** Rest as the runner holds it: the last set's stamp (null when nothing is resting), the rest Skip was tapped on, and the rest setting. */
export interface Rest {
  startedAt: number | null
  skipped: number | null
  seconds: number
}

/** The instant to alert at, in epoch milliseconds, or null for no alert: nothing resting, the rest skipped, or already over. */
export function restAlertAt(rest: Rest, now: number): number | null {
  if (rest.startedAt === null || !Number.isFinite(rest.startedAt) || rest.startedAt === rest.skipped) return null
  const at = rest.startedAt + rest.seconds * 1000
  return at > now ? at : null
}
