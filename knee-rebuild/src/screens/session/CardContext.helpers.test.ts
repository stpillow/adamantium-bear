import { describe, expect, it } from 'vitest'
import { exerciseById, program } from '../../program/program.ts'
import type { LastTime } from '../../rules/lastTime.ts'
import { plateLoaded } from '../../rules/plates.ts'
import { slotsById } from '../../rules/setUnit.ts'
import type { SetLog, Workout } from '../../schema/index.ts'
import { lastTimeFor, lastTimeLine, lastTimeSide, plateLine, stackWords } from './CardContext.helpers.ts'

const SLOTS = slotsById(program.templates)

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
    // The line reads "bar" for the Smith and "sled" for anything else plate-loaded: true while the catalog's
    // only plate-loaded machine that isn't the Smith is the 45° leg press. A new one fails here, before it is called a sled.
    const loaded = program.exercises.filter(plateLoaded)
    expect(loaded.filter((e) => e.loadType === 'smith-plates').map((e) => e.id).sort()).toEqual(['smith-bench-press', 'smith-box-squat', 'smith-hip-thrust', 'smith-rdl'])
    expect(loaded.filter((e) => e.loadType !== 'smith-plates').map((e) => e.id)).toEqual(['leg-press-45'])
    // And nothing is plate-loaded in a unit the plates aren't in.
    expect(program.exercises.filter((e) => (e.loadType === 'plates' || e.loadType === 'smith-plates') && !plateLoaded(e))).toEqual([])
  })
})

describe('last time on the card (PROGRAM-QUESTIONS 242)', () => {
  const legPress = exerciseById('leg-press')

  it('groups the sets at one load: the day, the load, each set’s reps, the pain rated', () => {
    expect(lastTimeLine(last([set('w', 1, 100, 12), set('w', 2, 100, 12), set('w', 3, 100, 10)]), legPress, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 100 lb × 12, 12, 10 · pain 2')
  })

  it('a load that changed mid-session starts a new group', () => {
    expect(lastTimeLine(last([set('w', 1, 90, 12), set('w', 2, 100, 10), set('w', 3, 100, 9)]), legPress, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 90 lb × 12; 100 lb × 10, 9 · pain 2')
  })

  it('pain that varied reads "up to" its worst; unrated pain says nothing', () => {
    expect(lastTimeLine(last([set('w', 1, 100, 12, { painDuring: 1 }), set('w', 2, 100, 12, { painDuring: 4 })]), legPress, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 100 lb × 12, 12 · pain up to 4')
    const { painDuring: _pain, ...unrated } = set('w', 1, 100, 12)
    expect(lastTimeLine(last([unrated]), legPress, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 100 lb × 12')
  })

  it('marks a stopped set and a rack-capped session', () => {
    expect(lastTimeLine(last([set('w', 1, 100, 12), set('w', 2, 100, 4, { stopped: true, stopReason: 'pain', painDuring: 6 })]), legPress, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 100 lb × 12, 4 (stopped) · pain up to 6')
    const dumbbell = exerciseById('goblet-squat-bench')
    expect(lastTimeLine(last([set('w', 1, 25, 10, { rackCapped: true })]), dumbbell, SLOTS, 'full')).toMatch(/ · the rack stopped the load short$/)
  })

  it('a tester’s line leaves the rack mark out: it is the engine’s, on a phone that once ran in full mode', () => {
    const dumbbell = exerciseById('goblet-squat-bench')
    const capped = last([set('w', 1, 25, 15, { rackCapped: true, painDuring: 1 })])
    expect(lastTimeLine(capped, dumbbell, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 25 lb × 15 · pain 1 · the rack stopped the load short')
    expect(lastTimeLine(capped, dumbbell, SLOTS, 'tester')).toBe('Last time, Tuesday Dec 8: 25 lb × 15 · pain 1')
    // Everything else is the log, the same in both modes.
    const plain = last([set('w', 1, 100, 12), set('w', 2, 100, 4, { stopped: true, stopReason: 'pain', painDuring: 6 })])
    expect(lastTimeLine(plain, legPress, SLOTS, 'tester')).toBe(lastTimeLine(plain, legPress, SLOTS, 'full'))
  })

  it('counts each set in the unit of the slot it ran on, not the card’s', () => {
    const walk = exerciseById('lateral-band-walk')
    const abductor = program.templates.flatMap((t) => t.slots).find((s) => s.repUnit === 'reps' && s.substitutionIds.includes('lateral-band-walk'))
    expect(abductor).toBeDefined()
    // 15 reps where it stood in for the abductor machine stay 15 reps on the card of its own slot, which counts steps.
    expect(lastTimeLine(last([set('w', 1, 0, 15, { slotId: abductor?.id ?? '', exerciseId: walk.id })]), walk, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 15 reps · pain 2')
    // And 12 steps on its own slot stay 12 steps on the abductor's card.
    expect(lastTimeLine(last([set('w', 1, 0, 12, { slotId: 'p2c-8a', exerciseId: walk.id }), set('w', 2, 0, 1, { slotId: 'p2c-8a', exerciseId: walk.id })]), walk, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 12 steps, 1 step · pain 2')
    // The carry is yards beside its load, the elliptical minutes.
    const carry = exerciseById('farmers-carry')
    expect(lastTimeLine(last([set('w', 1, 50, 40, { slotId: 'p1c-7', exerciseId: carry.id }), set('w', 2, 50, 40, { slotId: 'p1c-7', exerciseId: carry.id })]), carry, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 50 lb each × 40 yd, 40 yd · pain 2')
    const elliptical = exerciseById('elliptical-easy')
    expect(lastTimeLine(last([set('w', 1, 0, 10, { slotId: 'p1a-9', exerciseId: elliptical.id })]), elliptical, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 10 min · pain 2')
  })

  it('is for the side of the set about to be done; with no set open, only a slot logged as both legs together keeps a line', () => {
    expect(lastTimeSide({ editing: false, stepSide: 'left', slotSides: ['right', 'left'] })).toBe('left')
    expect(lastTimeSide({ editing: false, stepSide: 'both', slotSides: ['both'] })).toBe('both')
    // A single-leg slot finished or stopped, tapped in the list: the card names no side, so no leg's numbers stand for the slot.
    expect(lastTimeSide({ editing: false, stepSide: undefined, slotSides: ['right', 'left'] })).toBeNull()
    expect(lastTimeSide({ editing: false, stepSide: undefined, slotSides: ['both'] })).toBe('both')
    expect(lastTimeSide({ editing: false, stepSide: undefined, slotSides: [] })).toBeNull()
    // An injured-only slot (the single-leg balance) logs one leg, and its finished card doesn't name that leg either.
    expect(lastTimeSide({ editing: false, stepSide: 'right', slotSides: ['right'] })).toBe('right')
    expect(lastTimeSide({ editing: false, stepSide: undefined, slotSides: ['right'] })).toBeNull()
    expect(lastTimeSide({ editing: false, stepSide: undefined, slotSides: ['left'] })).toBeNull()
    // While a set is being corrected the card shows that set, not the next one.
    expect(lastTimeSide({ editing: true, stepSide: 'left', slotSides: ['right', 'left'] })).toBeNull()
  })

  it('bodyweight work lists its counts with the unit once; timed work in seconds', () => {
    const bodyweight = exerciseById('dead-bug')
    expect(lastTimeLine(last([set('w', 1, 0, 10), set('w', 2, 0, 10)]), bodyweight, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 10, 10 reps · pain 2')
    expect(lastTimeLine(last([set('w', 1, 0, 1)]), bodyweight, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 1 rep · pain 2')
    expect(lastTimeLine(last([set('w', 1, 0, 10), set('w', 2, 0, 4, { stopped: true, stopReason: 'fatigue' })]), bodyweight, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 10 reps, 4 reps (stopped) · pain 2')
    expect(lastTimeLine(last([set('w', 1, 0, 40, { slotId: 'p1c-7' }), set('w', 2, 0, 40, { slotId: 'p1c-7' })]), bodyweight, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 40 yd, 40 yd · pain 2')
    const { reps: _a, ...one } = set('w', 1, 0, 1)
    const { reps: _b, ...two } = set('w', 2, 0, 1)
    expect(lastTimeLine(last([{ ...one, seconds: 30 }, { ...two, seconds: 25 }]), bodyweight, SLOTS, 'full')).toBe('Last time, Tuesday Dec 8: 30 s, 25 s · pain 2')
  })

  it('says the step a set was done at', () => {
    const stepUp = exerciseById('step-up')
    const line = lastTimeLine(last([set('w', 1, 20, 10, { side: 'right', heightIn: 6 }), set('w', 2, 20, 10, { side: 'right', heightIn: 6 })]), stepUp, SLOTS, 'full')
    expect(line).toBe('Last time, Tuesday Dec 8: 20 lb each, 6 in. step × 10, 10 · pain 2')
  })

  it('is null with no earlier session', () => {
    expect(lastTimeLine(null, legPress, SLOTS, 'full')).toBeNull()
    expect(lastTimeLine(last([]), legPress, SLOTS, 'full')).toBeNull()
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
