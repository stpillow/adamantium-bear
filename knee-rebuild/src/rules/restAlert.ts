/*
 * When the iPhone app's rest alert sounds (M-N3): the same instant the timer on screen reads "Go".
 * The app hands this instant to iOS, which alerts with the screen locked; no JavaScript runs then.
 */

/** Rest as the runner holds it: the last set's stamp (null when nothing is resting), the rest Skip was tapped on, the rest setting, and whether a set is left. */
export interface Rest {
  startedAt: number | null
  skipped: number | null
  seconds: number
  /** Whether the run order still has a set to do: after the last one there is nothing to be called back for. */
  setsLeft: boolean
}

/** The instant to alert at, in epoch milliseconds, or null for no alert: nothing resting, no set left, the rest skipped, or already over. */
export function restAlertAt(rest: Rest, now: number): number | null {
  if (!rest.setsLeft || rest.startedAt === null || !Number.isFinite(rest.startedAt) || rest.startedAt === rest.skipped) return null
  const at = rest.startedAt + rest.seconds * 1000
  return at > now ? at : null
}
