import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { program } from '../program/program.ts'
import type { SetLog, Workout } from '../schema/index.ts'
import { db } from './db.ts'
import { correctSession, defaultSettings, ensureLocations, ensureSettings, putWorkout, upsertSet } from './repo.ts'

// A correction to a finished session: the sets change, the session stays finished.

const workout: Workout = {
  id: 'w1',
  date: '2026-11-03',
  templateId: 'p1-a',
  phase: 1,
  week: 1,
  isDeload: false,
  status: 'finished',
  startedAt: '2026-11-03T14:00:00.000Z',
  finishedAt: '2026-11-03T15:00:00.000Z',
  maxPainDuring: 7,
  sessionRpe: 6,
  durationMinutes: 40,
}

const set = (setNumber: number, extra: Partial<SetLog> = {}): SetLog => ({
  id: `w1:p1a-1:both:${setNumber}`,
  workoutId: 'w1',
  slotId: 'p1a-1',
  exerciseId: 'leg-press',
  setNumber,
  side: 'both',
  load: 90,
  loadUnit: 'lb',
  reps: 10,
  painDuring: 7,
  stopped: false,
  ...extra,
})

beforeEach(async () => {
  await db.delete({ disableAutoOpen: false })
  await ensureSettings(defaultSettings(program))
  await ensureLocations(program, '2026-11-02')
  await putWorkout(workout)
  await upsertSet(set(1))
  await upsertSet(set(2))
})

describe('correctSession', () => {
  it('keeps the session finished and moves only its max pain', async () => {
    await correctSession('w1', { put: [set(1, { painDuring: 1 })], remove: ['w1:p1a-1:both:2'] }, 1)
    expect(await db.workouts.get('w1')).toEqual({ ...workout, maxPainDuring: 1 })
    expect(await db.setLogs.toArray()).toEqual([set(1, { painDuring: 1 })])
  })

  it('refuses a session that is still open', async () => {
    const { finishedAt: _f, ...rest } = workout
    void _f
    await putWorkout({ ...rest, status: 'in-progress' })
    await expect(correctSession('w1', { put: [set(1, { painDuring: 1 })], remove: [] }, 1)).rejects.toThrow('still open')
    expect((await db.setLogs.get(set(1).id))?.painDuring).toBe(7)
    expect((await db.workouts.get('w1'))?.maxPainDuring).toBe(7)
  })

  it('refuses to remove the last set, and keeps it', async () => {
    await expect(correctSession('w1', { put: [], remove: [set(1).id, set(2).id] }, 7)).rejects.toThrow('at least one set')
    expect(await db.setLogs.count()).toBe(2)
  })

  it('refuses a set of another workout', async () => {
    await expect(correctSession('w1', { put: [set(1, { workoutId: 'w2' })], remove: [] }, 7)).rejects.toThrow()
    await upsertSet(set(1, { workoutId: 'w2' }))
    await expect(correctSession('w1', { put: [], remove: ['w2:p1a-1:both:1'] }, 7)).rejects.toThrow()
    expect(await db.setLogs.count()).toBe(3)
  })

  it('writes nothing when a set is invalid', async () => {
    await expect(correctSession('w1', { put: [set(1, { painDuring: 1 }), set(2, { painDuring: 11 })], remove: [] }, 1)).rejects.toThrow()
    expect((await db.setLogs.get(set(1).id))?.painDuring).toBe(7)
    expect((await db.workouts.get('w1'))?.maxPainDuring).toBe(7)
  })
})
