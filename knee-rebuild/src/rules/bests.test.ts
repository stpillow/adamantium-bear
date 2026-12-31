import { describe, expect, it } from 'vitest'
import type { SetLog, Workout } from '../schema/index.ts'
import { bestSets } from './bests.ts'
import { attachChecks } from './history.ts'

const workout = (id: string, date: string, status: Workout['status'] = 'finished'): Workout => ({ id, date, templateId: 'p1-a', phase: 1, week: 1, isDeload: false, status })
const set = (workoutId: string, side: SetLog['side'], n: number, load: number, reps: number, over: Partial<SetLog> = {}): SetLog => ({
  id: `${workoutId}-${side}-${n}`,
  workoutId,
  slotId: 'p1a-1',
  exerciseId: 'leg-press',
  setNumber: n,
  side,
  load,
  loadUnit: 'lb',
  reps,
  painDuring: 1,
  stopped: false,
  ...over,
})

const brief = (records: ReturnType<typeof attachChecks>, direction: 'up' | 'down' = 'up') =>
  bestSets(records, 'leg-press', direction).map((b) => ({ side: b.side, date: b.date, load: b.set.load, reps: b.set.reps, sessions: b.sessions, since: b.since }))

describe('bestSets: each side’s best finished set, like for like', () => {
  it('takes the heaviest set, then the most reps, and counts the sessions since', () => {
    const records = attachChecks(
      [workout('w1', '2026-12-01'), workout('w2', '2026-12-08'), workout('w3', '2026-12-15')],
      [set('w1', 'both', 1, 90, 12), set('w2', 'both', 1, 100, 10), set('w2', 'both', 2, 100, 12), set('w3', 'both', 1, 100, 11)],
      [],
    )
    expect(brief(records)).toEqual([{ side: 'both', date: '2026-12-08', load: 100, reps: 12, sessions: 3, since: 1 }])
  })

  it('a tie keeps the day it was first done', () => {
    const records = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [set('w1', 'both', 1, 100, 12), set('w2', 'both', 1, 100, 12)], [])
    expect(brief(records)).toEqual([{ side: 'both', date: '2026-12-01', load: 100, reps: 12, sessions: 2, since: 1 }])
  })

  it('the latest session holding the best reads 0 since', () => {
    const records = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [set('w1', 'both', 1, 90, 12), set('w2', 'both', 1, 100, 12)], [])
    expect(brief(records)).toEqual([{ side: 'both', date: '2026-12-08', load: 100, reps: 12, sessions: 2, since: 0 }])
  })

  it('a stopped set is never a best, and a session with only stopped sets isn’t counted', () => {
    const records = attachChecks(
      [workout('w1', '2026-12-01'), workout('w2', '2026-12-08')],
      [set('w1', 'both', 1, 90, 12), set('w2', 'both', 1, 140, 3, { stopped: true, stopReason: 'pain' })],
      [],
    )
    expect(brief(records)).toEqual([{ side: 'both', date: '2026-12-01', load: 90, reps: 12, sessions: 1, since: 0 }])
    const onlyStopped = attachChecks([workout('w1', '2026-12-01')], [set('w1', 'both', 1, 140, 3, { stopped: true, stopReason: 'pain' })], [])
    expect(brief(onlyStopped)).toEqual([])
  })

  it('reads sessions finished or ended early, never one in progress', () => {
    const records = attachChecks(
      [workout('w1', '2026-12-01'), workout('w2', '2026-12-08', 'abandoned'), workout('w3', '2026-12-15', 'in-progress')],
      [set('w1', 'both', 1, 90, 12), set('w2', 'both', 1, 100, 12), set('w3', 'both', 1, 200, 12)],
      [],
    )
    expect(brief(records)).toEqual([{ side: 'both', date: '2026-12-08', load: 100, reps: 12, sessions: 2, since: 0 }])
  })

  it('each side has its own best, in the order the sides were first logged', () => {
    const records = attachChecks(
      [workout('w1', '2026-12-01'), workout('w2', '2026-12-08')],
      [set('w1', 'right', 1, 20, 8), set('w1', 'left', 1, 30, 8), set('w2', 'right', 1, 25, 8), set('w2', 'left', 1, 30, 7)],
      [],
    )
    expect(brief(records)).toEqual([
      { side: 'right', date: '2026-12-08', load: 25, reps: 8, sessions: 2, since: 0 },
      { side: 'left', date: '2026-12-01', load: 30, reps: 8, sessions: 2, since: 1 },
    ])
  })

  it('on an assisted exercise less help is the better set', () => {
    const records = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [set('w1', 'both', 1, 60, 8), set('w2', 'both', 1, 40, 6)], [])
    expect(brief(records, 'down')).toEqual([{ side: 'both', date: '2026-12-08', load: 40, reps: 6, sessions: 2, since: 0 }])
    expect(brief(records, 'up')).toEqual([{ side: 'both', date: '2026-12-01', load: 60, reps: 8, sessions: 2, since: 1 }])
  })

  it('compares like for like: only sets at the setup the latest session ended on', () => {
    // 20 lb at a 6 in. step, then the step went to 8 in. at a lighter load: the 6 in. sets are no best at 8 in.
    const records = attachChecks(
      [workout('w1', '2026-12-01'), workout('w2', '2026-12-08'), workout('w3', '2026-12-15')],
      [set('w1', 'right', 1, 20, 10, { heightIn: 6 }), set('w2', 'right', 1, 10, 10, { heightIn: 8 }), set('w3', 'right', 1, 15, 8, { heightIn: 8 })],
      [],
    )
    expect(brief(records)).toEqual([{ side: 'right', date: '2026-12-15', load: 15, reps: 8, sessions: 2, since: 0 }])
    // The same for a range stop and a stage.
    const range = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [set('w1', 'both', 1, 60, 12, { rangeStopDeg: 45 }), set('w2', 'both', 1, 40, 12, { rangeStopDeg: 30 })], [])
    expect(brief(range)).toEqual([{ side: 'both', date: '2026-12-08', load: 40, reps: 12, sessions: 1, since: 0 }])
    const stage = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [set('w1', 'both', 1, 0, 12, { stage: 0 }), set('w2', 'both', 1, 0, 6, { stage: 1 })], [])
    expect(brief(stage)).toEqual([{ side: 'both', date: '2026-12-08', load: 0, reps: 6, sessions: 1, since: 0 }])
  })

  it('counts seconds as it counts reps', () => {
    const timed = (workoutId: string, seconds: number): SetLog => {
      const { reps: _reps, ...rest } = set(workoutId, 'both', 1, 0, 1)
      return { ...rest, seconds }
    }
    const records = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [timed('w1', 30), timed('w2', 45)], [])
    const [best] = bestSets(records, 'leg-press')
    expect(best?.set.seconds).toBe(45)
    expect(best?.date).toBe('2026-12-08')
  })

  it('reads only the exercise asked for, and is empty with nothing logged', () => {
    const records = attachChecks([workout('w1', '2026-12-01')], [set('w1', 'both', 1, 90, 12), set('w1', 'both', 1, 300, 12, { exerciseId: 'leg-curl', id: 'other' })], [])
    expect(brief(records)).toEqual([{ side: 'both', date: '2026-12-01', load: 90, reps: 12, sessions: 1, since: 0 }])
    expect(bestSets([], 'leg-press')).toEqual([])
    expect(bestSets(records, 'hip-abductor')).toEqual([])
  })
})
