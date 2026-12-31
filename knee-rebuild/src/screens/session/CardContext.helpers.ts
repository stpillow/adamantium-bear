import { shortDateWords } from '../../rules/dateWords.ts'
import type { WorkoutRecord } from '../../rules/history.ts'
import { lastTime, type LastTime } from '../../rules/lastTime.ts'
import { plateLoaded, plateSplit } from '../../rules/plates.ts'
import type { Exercise, IsoDate, RepUnit, SetLog, SetSide, Workout } from '../../schema/index.ts'
import { loadWords, showsLoad } from '../SessionRunner.helpers.ts'

/*
 * What the Now card says around the set, beside the prescription (Batch G, PROGRAM-QUESTIONS 241,
 * 242): the plates for the load in the field, and what the last session logged. Words only. Both
 * are the same in full and tester mode: one is arithmetic on a typed number, the other is the log
 * read back, and neither carries a reading or a prescription.
 */

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** A stack heaviest first, equal plates counted: [45, 45, 25] is "2 × 45 + 25". */
export function stackWords(plates: readonly number[]): string {
  const groups: { plate: number; count: number }[] = []
  for (const plate of plates) {
    const last = groups.at(-1)
    if (last && last.plate === plate) last.count += 1
    else groups.push({ plate, count: 1 })
  }
  return groups.map((g) => (g.count > 1 ? `${g.count} × ${g.plate}` : `${g.plate}`)).join(' + ')
}

/**
 * The line under the load field of a plate-loaded lift: one side's plates for the load in the
 * field, "Each side: 45 + 25 + 10". The empty bar or sled says so. A half the plates can't make
 * says what is left over a side, never a heavier stack than was typed. Null for any other exercise
 * and while no load is in.
 */
export function plateLine(load: number | null, exercise: Pick<Exercise, 'loadType' | 'loadUnit'>): string | null {
  if (load === null || !plateLoaded(exercise)) return null
  const split = plateSplit(load)
  if (split === null) return null
  if (load === 0) return exercise.loadType === 'smith-plates' ? 'Empty bar: no plates.' : 'Empty sled: no plates.'
  if (split.plates.length === 0) return `Each side: ${split.perSide} lb, lighter than the smallest plate.`
  const stack = `Each side: ${stackWords(split.plates)}`
  return split.short > 0 ? `${stack}, and ${split.short} lb a side these plates can’t make.` : stack
}

/**
 * The last session before `before` that logged this side of this exercise (src/rules' `lastTime`),
 * from the stored workouts and sets. Only the workouts that logged it are joined, so the card can
 * ask on every render.
 */
export function lastTimeFor(input: { workouts: readonly Workout[]; setLogs: readonly SetLog[]; exerciseId: string; side: SetSide; before: IsoDate }): LastTime | null {
  const byWorkout = new Map<string, SetLog[]>()
  for (const s of input.setLogs) {
    if (s.exerciseId !== input.exerciseId || s.side !== input.side) continue
    const sets = byWorkout.get(s.workoutId)
    if (sets) sets.push(s)
    else byWorkout.set(s.workoutId, [s])
  }
  const records: WorkoutRecord[] = input.workouts.filter((w) => byWorkout.has(w.id)).map((workout) => ({ workout, sets: byWorkout.get(workout.id) ?? [] }))
  return lastTime(records, { exerciseId: input.exerciseId, side: input.side, before: input.before })
}

const unitWord = (set: SetLog, repUnit: RepUnit) => (set.seconds !== undefined ? ' s' : { reps: '', seconds: '', minutes: ' min', yards: ' yd', steps: ' steps' }[repUnit])

/** What a set was done at beyond its load: the step, the range stop, the stage. */
function setupWords(set: SetLog, exercise: Pick<Exercise, 'stages'>): string {
  return [
    set.heightIn !== undefined ? `${set.heightIn} in. step` : '',
    set.rangeStopDeg !== undefined ? `to ${set.rangeStopDeg}°` : '',
    set.stage !== undefined && exercise.stages ? (exercise.stages[set.stage] ?? '') : '',
  ]
    .filter(Boolean)
    .join(', ')
}

/**
 * The card's "Last time" line: the day, then the sets as logged, sets at one load and setup
 * grouped ("100 lb × 12, 12, 10"), a stopped set marked, and the pain that was rated. Null with no
 * earlier session.
 */
export function lastTimeLine(last: LastTime | null, exercise: Exercise, repUnit: RepUnit): string | null {
  if (last === null || last.sets.length === 0) return null
  const loaded = showsLoad(exercise)
  const groups: { head: string; unit: string; items: { n: number; stopped: boolean }[] }[] = []
  for (const set of last.sets) {
    const head = [loaded ? loadWords(set.load, exercise) : '', setupWords(set, exercise)].filter(Boolean).join(', ')
    const unit = unitWord(set, repUnit)
    const item = { n: set.seconds ?? set.reps ?? 0, stopped: set.stopped }
    const group = groups.at(-1)
    if (group && group.head === head && group.unit === unit) group.items.push(item)
    else groups.push({ head, unit, items: [item] })
  }
  const stoppedMark = (stopped: boolean) => (stopped ? ' (stopped)' : '')
  const sets = groups
    .map((g) => {
      const counts = g.items.map((i) => `${i.n}${g.unit}${stoppedMark(i.stopped)}`).join(', ')
      if (g.head !== '') return `${g.head} × ${counts}`
      if (g.unit !== '') return counts
      // Bare reps with nothing to multiply: the unit is said once after the list, or on each count when one was stopped.
      if (g.items.some((i) => i.stopped)) return g.items.map((i) => `${i.n} ${plural(i.n, 'rep', 'reps')}${stoppedMark(i.stopped)}`).join(', ')
      return `${g.items.map((i) => i.n).join(', ')} ${g.items.length === 1 ? plural(g.items[0]?.n ?? 0, 'rep', 'reps') : 'reps'}`
    })
    .join('; ')
  const rated = last.sets.map((s) => s.painDuring).filter((p): p is number => p !== undefined)
  const top = rated.length > 0 ? Math.max(...rated) : null
  const pain = top === null ? '' : ` · pain ${rated.every((p) => p === top) ? top : `up to ${top}`}`
  const capped = last.sets.some((s) => s.rackCapped === true) ? ' · the rack stopped the load short' : ''
  return `Last time, ${shortDateWords(last.date)}: ${sets}${pain}${capped}`
}
