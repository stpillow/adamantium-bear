import { describe, expect, it } from 'vitest'
import type { SetLog, Workout } from '../schema/index.ts'
import { attachChecks } from './history.ts'
import { lastTime } from './lastTime.ts'

const workout = (id: string, date: string, status: Workout['status'] = 'finished', startedAt?: string): Workout => ({ id, date, templateId: 'p1-a', phase: 1, week: 1, isDeload: false, status, ...(startedAt ? { startedAt } : {}) })
const set = (workoutId: string, side: SetLog['side'], n: number, load: number, reps: number, exerciseId = 'leg-press', slotId = 'p1a-1'): SetLog => ({
  id: `${workoutId}-${exerciseId}-${slotId}-${side}-${n}`,
  workoutId,
  slotId,
  exerciseId,
  setNumber: n,
  side,
  load,
  loadUnit: 'lb',
  reps,
  painDuring: 1,
  stopped: false,
})

describe('lastTime: what the most recent earlier session logged for an exercise and side', () => {
  it('takes the latest session before the day, its sets in set order', () => {
    const records = attachChecks(
      [workout('w2', '2026-12-08'), workout('w1', '2026-12-01')],
      [set('w1', 'both', 1, 90, 12), set('w2', 'both', 2, 100, 11), set('w2', 'both', 1, 100, 12), set('w2', 'both', 3, 100, 10)],
      [],
    )
    const last = lastTime(records, { exerciseId: 'leg-press', side: 'both', before: '2026-12-15' })
    expect(last?.date).toBe('2026-12-08')
    expect(last?.workoutId).toBe('w2')
    expect(last?.sets.map((s) => [s.setNumber, s.load, s.reps])).toEqual([
      [1, 100, 12],
      [2, 100, 11],
      [3, 100, 10],
    ])
  })

  it('is strictly before the day: today’s session is never its own last time, nor is an earlier attempt today', () => {
    const records = attachChecks([workout('w1', '2026-12-01'), workout('today', '2026-12-08', 'in-progress'), workout('earlier', '2026-12-08', 'abandoned')], [set('w1', 'both', 1, 90, 12), set('today', 'both', 1, 100, 12), set('earlier', 'both', 1, 95, 12)], [])
    expect(lastTime(records, { exerciseId: 'leg-press', side: 'both', before: '2026-12-08' })?.workoutId).toBe('w1')
  })

  it('reads by the day a session happened, so correcting an old session sees only what came before it', () => {
    const records = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08'), workout('w3', '2026-12-15')], [set('w1', 'both', 1, 90, 12), set('w2', 'both', 1, 100, 12), set('w3', 'both', 1, 110, 12)], [])
    expect(lastTime(records, { exerciseId: 'leg-press', side: 'both', before: '2026-12-08' })?.workoutId).toBe('w1')
    expect(lastTime(records, { exerciseId: 'leg-press', side: 'both', before: '2026-12-01' })).toBeNull()
  })

  it('counts a session ended early, never one in progress or only planned', () => {
    const records = attachChecks(
      [workout('done', '2026-12-01'), workout('ended', '2026-12-03', 'abandoned'), workout('open', '2026-12-05', 'in-progress'), workout('planned', '2026-12-06', 'planned')],
      [set('done', 'both', 1, 90, 12), set('ended', 'both', 1, 95, 6), set('open', 'both', 1, 100, 12), set('planned', 'both', 1, 105, 12)],
      [],
    )
    expect(lastTime(records, { exerciseId: 'leg-press', side: 'both', before: '2026-12-15' })?.workoutId).toBe('ended')
  })

  it('matches the side exactly, each side to its own last session', () => {
    const records = attachChecks(
      [workout('w1', '2026-12-01'), workout('w2', '2026-12-08')],
      [
        set('w1', 'right', 1, 20, 8, 'bulgarian-split-squat'),
        set('w1', 'left', 1, 25, 8, 'bulgarian-split-squat'),
        // The injured side stopped the exercise on w2, so the left was never logged that day.
        set('w2', 'right', 1, 20, 5, 'bulgarian-split-squat'),
      ],
      [],
    )
    expect(lastTime(records, { exerciseId: 'bulgarian-split-squat', side: 'right', before: '2026-12-15' })?.workoutId).toBe('w2')
    expect(lastTime(records, { exerciseId: 'bulgarian-split-squat', side: 'left', before: '2026-12-15' })?.workoutId).toBe('w1')
    expect(lastTime(records, { exerciseId: 'bulgarian-split-squat', side: 'both', before: '2026-12-15' })).toBeNull()
  })

  it('skips a session that didn’t log the exercise, and is null with nothing logged', () => {
    const records = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [set('w1', 'both', 1, 90, 12), set('w2', 'both', 1, 40, 12, 'leg-curl')], [])
    expect(lastTime(records, { exerciseId: 'leg-press', side: 'both', before: '2026-12-15' })?.workoutId).toBe('w1')
    expect(lastTime(records, { exerciseId: 'hip-abductor', side: 'both', before: '2026-12-15' })).toBeNull()
    expect(lastTime([], { exerciseId: 'leg-press', side: 'both', before: '2026-12-15' })).toBeNull()
  })

  it('keeps stopped sets, as logged', () => {
    const stopped: SetLog = { ...set('w1', 'both', 2, 90, 4), stopped: true, stopReason: 'fatigue' }
    const records = attachChecks([workout('w1', '2026-12-01')], [set('w1', 'both', 1, 90, 12), stopped], [])
    expect(lastTime(records, { exerciseId: 'leg-press', side: 'both', before: '2026-12-15' })?.sets.map((s) => s.stopped)).toEqual([false, true])
  })

  it('of two sessions on one day, takes the one started later; the same exercise on two slots keeps both slots’ sets', () => {
    const records = attachChecks(
      [workout('late', '2026-12-01', 'finished', '2026-12-01T18:00:00.000Z'), workout('early', '2026-12-01', 'abandoned', '2026-12-01T09:00:00.000Z')],
      [set('early', 'both', 1, 80, 12), set('late', 'both', 1, 90, 12), set('late', 'both', 1, 70, 15, 'leg-press', 'added-1')],
      [],
    )
    const last = lastTime(records, { exerciseId: 'leg-press', side: 'both', before: '2026-12-15' })
    expect(last?.workoutId).toBe('late')
    expect(last?.sets.map((s) => s.load)).toEqual([70, 90])
  })
})
