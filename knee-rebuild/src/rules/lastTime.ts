import type { IsoDate, SetLog, SetSide } from '../schema/index.ts'
import type { WorkoutRecord } from './history.ts'

/*
 * Last time (Batch G; feature-plan candidate 6, "previous-session ghost values"; PROGRAM-QUESTIONS
 * 242). What the most recent earlier session logged for the exercise and side on the card, shown
 * beside today's set so a hold ("repeat the last session exactly") or a step up can be checked
 * against what was actually done.
 *
 * DISPLAY ONLY. It reads the log and decides nothing: the prescription, the prefill, the readings
 * and the gates never see it. It is what was logged, in both engine modes, so it carries no reading.
 */

const happened = (r: WorkoutRecord) => r.workout.status === 'finished' || r.workout.status === 'abandoned'

export interface LastTime {
  date: IsoDate
  workoutId: string
  /** That session's sets of the exercise on that side, slot by slot in set order; stopped sets included, as logged. */
  sets: SetLog[]
}

/**
 * The most recent session dated before `before` that logged this side of this exercise, finished or
 * ended early, with those sets. Strictly before the day: the session being run is never its own last
 * time, and neither is an earlier attempt the same day (as `recordsBefore` reads it). A session
 * logged late keeps its own date, so "last time" is by the day it happened, never by when it was
 * typed. The side is matched exactly: a side logged as both last time says nothing about one leg.
 * Of two sessions on one day, the one started later. Null when there is none.
 */
export function lastTime(records: readonly WorkoutRecord[], input: { exerciseId: string; side: SetSide; before: IsoDate }): LastTime | null {
  let pick: { record: WorkoutRecord; sets: SetLog[] } | null = null
  for (const record of records) {
    if (!happened(record) || !(record.workout.date < input.before)) continue
    const sets = record.sets.filter((s) => s.exerciseId === input.exerciseId && s.side === input.side)
    if (sets.length === 0) continue
    const later =
      pick === null ||
      record.workout.date > pick.record.workout.date ||
      (record.workout.date === pick.record.workout.date && (record.workout.startedAt ?? '') >= (pick.record.workout.startedAt ?? ''))
    if (later) pick = { record, sets }
  }
  if (pick === null) return null
  return { date: pick.record.workout.date, workoutId: pick.record.workout.id, sets: [...pick.sets].sort((a, b) => a.slotId.localeCompare(b.slotId) || a.setNumber - b.setNumber) }
}
