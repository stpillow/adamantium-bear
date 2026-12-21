import { describe, expect, it } from 'vitest'
import { exerciseById } from '../../program/program.ts'
import type { LastTime } from '../../rules/lastTime.ts'
import type { SetLog, Workout } from '../../schema/index.ts'
import { lastTimeFor, lastTimeLine, plateLine, stackWords } from './CardContext.helpers.ts'

const workout = (id: string, date: string, status: Workout['status'] = 'finished'): Workout => ({ id, date, templateId: 'p1-a', phase: 1, week: 1, isDeload: false, status })
const set = (workoutId: string, n: number, load: number, reps: number, over: Partial<SetLog> = {}): SetLog => ({
  id: `${workoutId}-${over.side ?? 'both'}-${n}`,
  workoutId,
  slotId: 'p1a-1',
  exerciseId: 'leg-press',
  setNumber: n,
  side: 'both',
  load,
  loadUnit: 'lb',
  reps,
  painDuring: 2,
  stopped: false,
  ...over,
})
const last = (sets: SetLog[], date = '2026-12-08'): LastTime => ({ date, workoutId: 'w', sets })

describe('plate math under the load field (PROGRAM-QUESTIONS 241)', () => {
  const smith = exerciseById('smith-box-squat')
  const sled = exerciseById('leg-press-45')

  it('says one side’s plates for the load in the field', () => {
    expect(plateLine(160, smith)).toBe('Each side: 45 + 25 + 10')
    expect(plateLine(90, smith)).toBe('Each side: 45')
    expect(plateLine(230, sled)).toBe('Each side: 2 × 45 + 25')
    expect(plateLine(20, smith)).toBe('Each side: 10')
  })

  it('counts equal plates rather than repeating them', () => {
    expect(stackWords([45, 45, 45, 10, 10, 2.5])).toBe('3 × 45 + 2 × 10 + 2.5')
    expect(stackWords([25])).toBe('25')
    expect(stackWords([])).toBe('')
  })

  it('the empty bar and the empty sled say so', () => {
    expect(plateLine(0, smith)).toBe('Empty bar: no plates.')
    expect(plateLine(0, sled)).toBe('Empty sled: no plates.')
  })

  it('a half the plates can’t make says what is left, never a heavier stack', () => {
    expect(plateLine(93, smith)).toBe('Each side: 45, and 1.5 lb a side these plates can’t make.')
    expect(plateLine(1, smith)).toBe('Each side: 0.5 lb, lighter than the smallest plate.')
  })

  it('says nothing for a stack, dumbbells or bodyweight, or while no load is in', () => {
    expect(plateLine(90, exerciseById('leg-press'))).toBeNull()
    expect(plateLine(20, exerciseById('goblet-squat-bench'))).toBeNull()
    expect(plateLine(null, smith)).toBeNull()
  })

  it('every plate-loaded exercise in the catalog is the Smith or the sled', () => {
    // The line reads "bar" for the Smith and "sled" for anything else plate-loaded: true while this holds.
    for (const id of ['smith-box-squat', 'smith-rdl', 'smith-hip-thrust', 'smith-bench-press']) expect(exerciseById(id).loadType).toBe('smith-plates')
    expect(sled.loadType).toBe('plates')
  })
})

describe('last time on the card (PROGRAM-QUESTIONS 242)', () => {
  const legPress = exerciseById('leg-press')

  it('groups the sets at one load: the day, the load, each set’s reps, the pain rated', () => {
    expect(lastTimeLine(last([set('w', 1, 100, 12), set('w', 2, 100, 12), set('w', 3, 100, 10)]), legPress, 'reps')).toBe('Last time, Tuesday Dec 8: 100 lb × 12, 12, 10 · pain 2')
  })

  it('a load that changed mid-session starts a new group', () => {
    expect(lastTimeLine(last([set('w', 1, 90, 12), set('w', 2, 100, 10), set('w', 3, 100, 9)]), legPress, 'reps')).toBe('Last time, Tuesday Dec 8: 90 lb × 12; 100 lb × 10, 9 · pain 2')
  })

  it('pain that varied reads "up to" its worst; unrated pain says nothing', () => {
    expect(lastTimeLine(last([set('w', 1, 100, 12, { painDuring: 1 }), set('w', 2, 100, 12, { painDuring: 4 })]), legPress, 'reps')).toBe('Last time, Tuesday Dec 8: 100 lb × 12, 12 · pain up to 4')
    const { painDuring: _pain, ...unrated } = set('w', 1, 100, 12)
    expect(lastTimeLine(last([unrated]), legPress, 'reps')).toBe('Last time, Tuesday Dec 8: 100 lb × 12')
  })

  it('marks a stopped set and a rack-capped session', () => {
    expect(lastTimeLine(last([set('w', 1, 100, 12), set('w', 2, 100, 4, { stopped: true, stopReason: 'pain', painDuring: 6 })]), legPress, 'reps')).toBe('Last time, Tuesday Dec 8: 100 lb × 12, 4 (stopped) · pain up to 6')
    const dumbbell = exerciseById('goblet-squat-bench')
    expect(lastTimeLine(last([set('w', 1, 25, 10, { rackCapped: true })]), dumbbell, 'reps')).toMatch(/ · the rack stopped the load short$/)
  })

  it('bodyweight work lists its counts with the unit once; timed work in seconds', () => {
    const bodyweight = exerciseById('dead-bug')
    expect(lastTimeLine(last([set('w', 1, 0, 10), set('w', 2, 0, 10)]), bodyweight, 'reps')).toBe('Last time, Tuesday Dec 8: 10, 10 reps · pain 2')
    expect(lastTimeLine(last([set('w', 1, 0, 1)]), bodyweight, 'reps')).toBe('Last time, Tuesday Dec 8: 1 rep · pain 2')
    expect(lastTimeLine(last([set('w', 1, 0, 10), set('w', 2, 0, 4, { stopped: true, stopReason: 'fatigue' })]), bodyweight, 'reps')).toBe('Last time, Tuesday Dec 8: 10 reps, 4 reps (stopped) · pain 2')
    expect(lastTimeLine(last([set('w', 1, 0, 40), set('w', 2, 0, 40)]), bodyweight, 'yards')).toBe('Last time, Tuesday Dec 8: 40 yd, 40 yd · pain 2')
    const { reps: _a, ...one } = set('w', 1, 0, 1)
    const { reps: _b, ...two } = set('w', 2, 0, 1)
    expect(lastTimeLine(last([{ ...one, seconds: 30 }, { ...two, seconds: 25 }]), bodyweight, 'seconds')).toBe('Last time, Tuesday Dec 8: 30 s, 25 s · pain 2')
  })

  it('says the step a set was done at', () => {
    const stepUp = exerciseById('step-up')
    const line = lastTimeLine(last([set('w', 1, 20, 10, { side: 'right', heightIn: 6 }), set('w', 2, 20, 10, { side: 'right', heightIn: 6 })]), stepUp, 'reps')
    expect(line).toBe('Last time, Tuesday Dec 8: 20 lb each, 6 in. step × 10, 10 · pain 2')
  })

  it('is null with no earlier session', () => {
    expect(lastTimeLine(null, legPress, 'reps')).toBeNull()
    expect(lastTimeLine(last([]), legPress, 'reps')).toBeNull()
  })

  it('lastTimeFor joins only the workouts that logged the exercise and side, and reads before the day', () => {
    const workouts = [workout('w1', '2026-12-01'), workout('w2', '2026-12-08'), workout('today', '2026-12-15', 'in-progress')]
    const setLogs = [set('w1', 1, 90, 12), set('w2', 1, 100, 12), set('w2', 1, 40, 12, { exerciseId: 'leg-curl', id: 'curl' }), set('today', 1, 110, 12)]
    const found = lastTimeFor({ workouts, setLogs, exerciseId: 'leg-press', side: 'both', before: '2026-12-15' })
    expect(found?.workoutId).toBe('w2')
    expect(found?.sets.map((s) => s.exerciseId)).toEqual(['leg-press'])
    expect(lastTimeFor({ workouts, setLogs, exerciseId: 'leg-press', side: 'right', before: '2026-12-15' })).toBeNull()
    expect(lastTimeFor({ workouts, setLogs, exerciseId: 'leg-press', side: 'both', before: '2026-12-01' })).toBeNull()
  })
})
