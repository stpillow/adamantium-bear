import type { IsoDate, SetLog, SetSide } from '../schema/index.ts'
import type { WorkoutRecord } from './history.ts'

/*
 * Best sets (Batch G; the feature plan's "PR / best-set history", with its rehab guard;
 * PROGRAM-QUESTIONS 243). For one exercise, each side's best finished set so far, and how many
 * sessions have come since, on Progress only.
 *
 * DISPLAY ONLY, and never in the session runner: a record shown mid-session is a nudge to push
 * through pain for a number, which is the one thing this program exists to prevent. Nothing reads
 * it: not a prescription, a reading, a gate or training load. No estimated one-rep max either: the
 * program works at 8 to 15 reps at RPE 6 to 8, outside the range the estimating formulas were
 * fitted on, so a number would look exact and be wrong.
 *
 * Like for like only (as symmetry's `unlike`, PROGRAM-QUESTIONS 112): a step height, a range stop
 * or a stage is part of how hard a set was, and loads don't carry it. So the best is taken among
 * the sets at the side's current setup, the one its latest session ended on, and no order between
 * setups is assumed.
 */

const happened = (r: WorkoutRecord) => r.workout.status === 'finished' || r.workout.status === 'abandoned'

const count = (s: SetLog) => s.reps ?? s.seconds ?? 0

/** What makes two sets like for like beyond load and count: the step, the range stop and the stage. */
const setupOf = (s: SetLog) => `${s.heightIn ?? ''}|${s.rangeStopDeg ?? ''}|${s.stage ?? ''}`

export interface BestSet {
  side: SetSide
  /** The day the best set was done. */
  date: IsoDate
  set: SetLog
  /** Sessions that finished a set on this side at this setup, the best one's own included. */
  sessions: number
  /** Of those, the ones dated after the best set's. 0: the latest session holds the best. */
  since: number
}

/**
 * Each side's best finished set of an exercise, sides in the order first logged. Finished or
 * ended-early sessions only; a stopped set is not a finished set and never a best. Heaviest load
 * first (lightest, for an assisted exercise, where less help is harder: `loadDirection` 'down'),
 * then the most reps or seconds; a tie goes to the earlier day, the day it was first done. A side
 * with no finished set at its current setup has no entry.
 */
export function bestSets(records: readonly WorkoutRecord[], exerciseId: string, loadDirection: 'up' | 'down' = 'up'): BestSet[] {
  const sessions = records
    .filter(happened)
    .map((r) => ({ date: r.workout.date, startedAt: r.workout.startedAt ?? '', sets: r.sets.filter((s) => s.exerciseId === exerciseId) }))
    .filter((r) => r.sets.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startedAt.localeCompare(b.startedAt))
  const sides: SetSide[] = []
  for (const session of sessions) for (const s of session.sets) if (!sides.includes(s.side)) sides.push(s.side)

  const better = (a: SetLog, b: SetLog) => (a.load !== b.load ? (loadDirection === 'down' ? a.load < b.load : a.load > b.load) : count(a) > count(b))

  const bests: BestSet[] = []
  for (const side of sides) {
    const own = sessions.map((r) => ({ date: r.date, sets: r.sets.filter((s) => s.side === side).sort((a, b) => a.setNumber - b.setNumber) })).filter((r) => r.sets.length > 0)
    const latest = own.at(-1)?.sets.at(-1)
    if (!latest) continue
    const setup = setupOf(latest)
    const alike = own.map((r) => ({ date: r.date, sets: r.sets.filter((s) => !s.stopped && setupOf(s) === setup) })).filter((r) => r.sets.length > 0)
    let best: { date: IsoDate; set: SetLog } | null = null
    // Oldest first and only a strictly better set replaces, so a tie keeps the day it was first done.
    for (const session of alike) for (const s of session.sets) if (best === null || better(s, best.set)) best = { date: session.date, set: s }
    if (best === null) continue
    const bestDate = best.date
    bests.push({ side, date: bestDate, set: best.set, sessions: alike.length, since: alike.filter((r) => r.date > bestDate).length })
  }
  return bests
}
