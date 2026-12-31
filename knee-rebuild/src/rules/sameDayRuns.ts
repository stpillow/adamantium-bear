import type { IsoDate, Run, RunType } from '../schema/index.ts'
import { isSwap } from './mileage.ts'
import { stravaIdFromUrl } from './stravaImport.ts'

/*
 * The runs a day already holds, and whether a Strava activity can be added to one of them. Two runs
 * in a day are legitimate, so nothing here blocks or merges, and no tolerance is guessed: the logger
 * states what is there and the runner decides.
 */

/** That date's stored runs, in id order. */
export function sameDayRuns(runs: readonly Run[], date: IsoDate): Run[] {
  return runs.filter((r) => r.date === date).sort((a, b) => a.id.localeCompare(b.id))
}

/** Whether an activity's link can go on a stored run: the run has none, the link is an activity's, and both are a run or both a swap. */
export function canAttach(run: Pick<Run, 'type' | 'stravaUrl'>, activity: { type: RunType | null; stravaUrl: string }): boolean {
  if (run.stravaUrl !== undefined || activity.type === null || stravaIdFromUrl(activity.stravaUrl) === null) return false
  return isSwap(run) === isSwap({ type: activity.type })
}
