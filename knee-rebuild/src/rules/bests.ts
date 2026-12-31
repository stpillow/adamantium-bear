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
 * or a stage is part of how hard a set was, and loads don't carry it; nor is a count of steps or
 * seconds a count of reps. So the best is taken among the sets at the side's current setup, the one
 * its latest session ended on, counted the way that set was counted, and no order between setups is
 * assumed.
 *
 * How long it has stood is counted in every session that logged the side since, whatever the setup
 * and whether or not a set was finished: a session stopped for pain is a session that came after,
 * and leaving it out would let the line call an old best "the latest session" (243(i)).
 */

const happened = (r: WorkoutRecord) => r.workout.status === 'finished' || r.workout.status === 'abandoned'

const count = (s: SetLog) => s.reps ?? s.seconds ?? 0

/** What a set's count is in when the caller doesn't say: seconds or reps, as the set stores it. */
const storedUnit = (s: SetLog) => (s.seconds !== undefined ? 'seconds' : 'reps')

export interface BestSet {
  side: SetSide
  /** The day the best set was done. */
  date: IsoDate
  set: SetLog
  /** Sessions that logged this side of the exercise at all, the best one's own included: any setup, and a session whose sets were all stopped. */
  sessions: number
  /** Of those, the ones that came after the best set's own, a later one the same day included. 0: the latest session holds the best. */
  since: number
}

/**
 * Each side's best finished set of an exercise, sides in the order first logged. Finished or
 * ended-early sessions only; a stopped set is not a finished set and never a best. Heaviest load
 * first (lightest, for an assisted exercise, where less help is harder: `loadDirection` 'down'),
 * then the most reps or seconds; a tie goes to the earlier day, the day it was first done. A side
 * with no finished set at its current setup has no entry. `unitOf` says what a set's count is in
 * (src/rules' `setUnit`), so 12 steps are never set against 15 reps; without it, seconds or reps as stored.
 */
export function bestSets(records: readonly WorkoutRecord[], exerciseId: string, loadDirection: 'up' | 'down' = 'up', unitOf: (set: SetLog) => string = storedUnit): BestSet[] {
  /** What makes two sets like for like beyond load and count: the step, the range stop, the stage, and what the count is in. */
  const setupOf = (s: SetLog) => `${s.heightIn ?? ''}|${s.rangeStopDeg ?? ''}|${s.stage ?? ''}|${unitOf(s)}`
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
    let best: { at: number; date: IsoDate; set: SetLog } | null = null
    // Oldest first and only a strictly better set replaces, so a tie keeps the day it was first done.
    for (const [at, session] of own.entries()) {
      for (const s of session.sets) if (!s.stopped && setupOf(s) === setup && (best === null || better(s, best.set))) best = { at, date: session.date, set: s }
    }
    if (best === null) continue
    // `own` is in the order the sessions happened (the day, then when each started), so what follows the best's own session came after it.
    bests.push({ side, date: best.date, set: best.set, sessions: own.length, since: own.length - 1 - best.at })
  }
  return bests
}
