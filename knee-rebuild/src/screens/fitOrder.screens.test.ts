import { describe, expect, it } from 'vitest'
import { PROGRAM, warmUpFor, type Gym } from '../app/session.ts'
import { homeLocation } from '../db/migrations.ts'
import type { History } from '../db/repo.ts'
import { templateFor } from '../program/program.ts'
import type { EngineMode } from '../rules/engineMode.ts'
import { DEFAULT_KIT, Location, Settings, type ProgramOverride, type SessionLetter, type SetLog, type Workout } from '../schema/index.ts'
import { runnerPlan } from './SessionRunner.helpers.ts'
import { liftPlanView } from './Today.helpers.ts'
import { fittedWords, windowWords } from './Window.helpers.ts'

// "It should cut upper body before knee" (Shawn, Nov 17; PROGRAM-QUESTIONS 274 to 276) as the two
// screens say it: the lines under "Time you have" on Today and in the runner name what is left out
// in the order it goes, the presses and the pulls before the knee work, and the runner then runs
// the knee work that is kept.

const homeAt: Location = homeLocation(80, PROGRAM.planetFitness, '2026-11-02', PROGRAM.equipmentListVersion)
/** A hotel gym: no lat pulldown, no seated leg curl, no leg press of either kind, and a 25 lb rack. */
const hotelAt: Location = Location.parse({
  ...homeAt,
  id: 'loc-hotel',
  name: 'Hotel',
  startedFrom: 'empty',
  present: homeAt.present.filter((id) => !['lat-pulldown', 'seated-leg-curl', 'seated-leg-press', 'leg-press-45'].includes(id)),
  dumbbellMaxLb: 25,
})
const settings: Settings = Settings.parse({ injuredSide: PROGRAM.injuredSide, startDate: PROGRAM.startDate, dumbbellMax: 80, restTimerSeconds: 60, painPerSet: false, currentPhase: 1, phaseEnteredWeek: 1 })
const historyOf = (over: Partial<History> = {}): History => ({ workouts: [], setLogs: [], morningChecks: [], runs: [], gateTests: [], sessionMoves: [], ...over })
const gymOf = (location: Location): Gym => ({ location, kit: DEFAULT_KIT })
const DAY = '2026-11-10'

/** Today's lines under "Time you have" for a Phase 1 session in week 2. */
const todayLines = (mode: EngineMode, letter: SessionLetter, minutes: number | null, location: Location = homeAt, history: History = historyOf()): string[] =>
  liftPlanView(mode, {
    template: templateFor(1, letter),
    week: 2,
    settings,
    history,
    gym: location,
    before: DAY,
    minutes,
    label: `Session ${letter}`,
    byId: new Map(PROGRAM.exercises.map((e) => [e.id, e])),
    items: PROGRAM.equipment,
  }).window
const leftOut = (lines: readonly string[]): string | undefined => lines.find((l) => l.startsWith('Left out:'))

const workoutOf = (letter: SessionLetter): Workout => ({ id: `${DAY}-p1-${letter.toLowerCase()}`, date: DAY, templateId: templateFor(1, letter).id, phase: 1, week: 2, isDeload: false, status: 'in-progress' })
const setOn = (workout: Workout, slotId: string, exerciseId: string): SetLog => ({ id: `${workout.id}:${slotId}:1`, workoutId: workout.id, slotId, exerciseId, setNumber: 1, side: 'both', load: 50, loadUnit: 'lb', reps: 10, stopped: false, rpe: 7, painDuring: 1 })
/** The runner's plan, and the lines SessionRunner.tsx puts under "Time you have" from it. */
const runner = (mode: EngineMode, letter: SessionLetter, minutes: number | null, over: { location?: Location; history?: History; sets?: SetLog[]; stored?: Record<string, string | null> } = {}) => {
  const location = over.location ?? homeAt
  const workout = workoutOf(letter)
  const sets = over.sets ?? []
  const history = over.history ?? historyOf({ workouts: [workout], setLogs: sets })
  const plan = runnerPlan(mode, { template: templateFor(1, letter), workout, settings, history, gym: gymOf(location), stored: over.stored ?? {}, minutes, sets, late: false })
  const nameOf = (slotId: string) => plan.everySlot.find((rs) => rs.plan.slot.id === slotId)?.plan.exercise.name ?? slotId
  return { plan, lines: windowWords(plan.fit, minutes, plan.ownCount, nameOf, warmUpFor(1, gymOf(location))), runs: plan.plans.map((rs) => rs.plan.exercise.name) }
}

describe('Today, the lines under "Time you have"', () => {
  it('Session A in 40 minutes: the elliptical, then the lat pulldown and the bench press, are left out; the knee work stays', () => {
    expect(todayLines('full', 'A', 40)).toEqual([
      'The full session is about 63 min, warm-up included.',
      'The warm-up takes the first 10 min (bike 5, knee circuit 5), leaving 30 for the exercises.',
      'In 40 min, 6 of 9 exercises fit (about 40 min, warm-up included).',
      'Left out: Elliptical, easy, Lat pulldown, Dumbbell bench press.',
    ])
  })

  it('as the minutes come down, the names stay in one order: upper body from the last backwards, then the rest from the end backwards', () => {
    const order = ['Elliptical, easy', 'Lat pulldown', 'Dumbbell bench press', 'Dead bug', 'Hip abductor machine', 'Standing calf raise on the leg press or Smith', 'Single-leg balance', 'Seated leg curl']
    const seen = new Set<number>()
    for (let minutes = 15; minutes <= 60; minutes += 5) {
      const line = leftOut(todayLines('full', 'A', minutes))
      if (!line) continue
      const names = order.filter((name) => line.includes(name))
      seen.add(names.length)
      // Never rearranged, and nothing named that is not in the order.
      expect(line, `${minutes} min`).toBe(`Left out: ${names.join(', ')}.`)
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 6, 7, 8])
  })

  it('the line by the minutes: 55, 50, 40, 35, 30 and 25', () => {
    expect(leftOut(todayLines('full', 'A', 55))).toBe('Left out: Elliptical, easy.')
    expect(leftOut(todayLines('full', 'A', 50))).toBe('Left out: Elliptical, easy, Lat pulldown.')
    expect(leftOut(todayLines('full', 'A', 40))).toBe('Left out: Elliptical, easy, Lat pulldown, Dumbbell bench press.')
    expect(leftOut(todayLines('full', 'A', 35))).toBe('Left out: Elliptical, easy, Lat pulldown, Dumbbell bench press, Dead bug.')
    // The circuit is cut last and leaves 7 minutes: the dead bug goes back into them (PROGRAM-QUESTIONS 276), so it is not named.
    expect(todayLines('full', 'A', 30).slice(-2)).toEqual([
      'In 30 min, 3 of 9 exercises fit (about 28 min, warm-up included).',
      'Left out: Elliptical, easy, Lat pulldown, Dumbbell bench press, Hip abductor machine, Standing calf raise on the leg press or Smith, Single-leg balance.',
    ])
    expect(leftOut(todayLines('full', 'A', 25))).toBe('Left out: Elliptical, easy, Lat pulldown, Dumbbell bench press, Dead bug, Hip abductor machine, Standing calf raise on the leg press or Smith, Single-leg balance.')
  })

  it('Sessions B and C: the press and the pull are named first', () => {
    expect(leftOut(todayLines('full', 'B', 50))).toBe('Left out: Seated dumbbell shoulder press.')
    expect(leftOut(todayLines('full', 'B', 45))).toBe('Left out: Seated dumbbell shoulder press, Seated cable row.')
    // At 40 the core pair at the end goes as one and leaves 6 minutes no knee exercise left out can use: the cable row goes back into them.
    expect(leftOut(todayLines('full', 'B', 40))).toBe('Left out: Seated dumbbell shoulder press, Side plank, Pallof press, standing.')
    expect(leftOut(todayLines('full', 'B', 35))).toBe('Left out: Seated dumbbell shoulder press, Seated cable row, Side plank, Pallof press, standing.')
    expect(leftOut(todayLines('full', 'C', 45))).toBe('Left out: Incline dumbbell press, Assisted pull-up, Cable hip abduction, ankle strap.')
    expect(leftOut(todayLines('full', 'C', 40))).toBe("Left out: Incline dumbbell press, Assisted pull-up, Cable hip abduction, ankle strap, Farmer's carry.")
  })

  it('at the hotel the line names what runs there: the assisted pull-up in the pulldown’s slot goes first all the same', () => {
    expect(leftOut(todayLines('full', 'A', 40, hotelAt))).toBe('Left out: Elliptical, easy, Assisted pull-up, Dumbbell bench press.')
  })

  it('a tester’s Today reads in the same order, over the written sets', () => {
    expect(todayLines('tester', 'A', 40)).toEqual([
      'The full session is about 71 min, warm-up included.',
      'The warm-up takes the first 10 min (bike 5, knee circuit 5), leaving 30 for the exercises.',
      'In 40 min, 5 of 9 exercises fit (about 37 min, warm-up included).',
      'Left out: Elliptical, easy, Lat pulldown, Dumbbell bench press, Dead bug.',
    ])
    expect(leftOut(todayLines('tester', 'A', 45, hotelAt))).toBe('Left out: Elliptical, easy, Assisted pull-up, Dumbbell bench press.')
  })

  it('with the full session, or minutes that fit it, nothing is left out and nothing about the order is said', () => {
    expect(todayLines('full', 'A', null)).toEqual(['The full session: about 63 min, warm-up included.'])
    expect(leftOut(todayLines('full', 'A', 120))).toBeUndefined()
  })
})

describe('the runner', () => {
  it('Session A in 40 minutes: the same lines as Today, and the cards are the knee work, in session order', () => {
    const { plan, lines, runs } = runner('full', 'A', 40)
    expect(lines).toEqual(todayLines('full', 'A', 40))
    expect(plan.fit.dropped).toEqual(['p1a-9', 'p1a-4', 'p1a-3'])
    expect(runs).toEqual(['Leg press, both legs', 'Seated leg curl', 'Hip abductor machine', 'Standing calf raise on the leg press or Smith', 'Single-leg balance', 'Dead bug'])
    expect(plan.steps.some((s) => s.slotId === 'p1a-3' || s.slotId === 'p1a-4')).toBe(false)
  })

  it('Session C in 45 minutes: the back extension and the carry run beside the leg extension, where the assisted pull-up and the incline press used to be kept', () => {
    const { lines, runs } = runner('full', 'C', 45)
    expect(leftOut(lines)).toBe('Left out: Incline dumbbell press, Assisted pull-up, Cable hip abduction, ankle strap.')
    expect(runs).toEqual(['Step-up', 'Dumbbell Romanian deadlift', 'Leg extension', '45° back extension', "Farmer's carry"])
  })

  it('a set already logged on the pulldown keeps it, and the bench press is the upper-body exercise that goes', () => {
    const workout = workoutOf('A')
    const { plan, lines, runs } = runner('full', 'A', 40, { sets: [setOn(workout, 'p1a-4', 'lat-pulldown')] })
    expect(plan.fit.dropped.slice(0, 2)).toEqual(['p1a-9', 'p1a-3'])
    expect(runs).toContain('Lat pulldown')
    expect(runs).not.toContain('Dumbbell bench press')
    expect(leftOut(lines)?.startsWith('Left out: Elliptical, easy, Dumbbell bench press, Dead bug')).toBe(true)
  })

  it('a tester’s runner reads in the same order and runs the knee work', () => {
    const { plan, lines, runs } = runner('tester', 'A', 40)
    expect(lines).toEqual(todayLines('tester', 'A', 40))
    expect(plan.fit.dropped).toEqual(['p1a-9', 'p1a-4', 'p1a-3', 'p1a-8'])
    expect(runs).toEqual(['Leg press, both legs', 'Seated leg curl', 'Hip abductor machine', 'Standing calf raise on the leg press or Smith', 'Single-leg balance'])
  })

  it('the minutes are fitted before this session’s swaps, as they always were: a swap never moves what is left out (PROGRAM-QUESTIONS 275)', () => {
    // A Program edit puts a core exercise on the bench press's list and a pull on the leg curl's; he swaps to each in the runner.
    const edits: ProgramOverride[] = [
      { slotId: 'p1a-3', substitutionIds: ['dead-bug'], editedOn: '2026-11-09' },
      { slotId: 'p1a-2', substitutionIds: ['face-pull'], editedOn: '2026-11-09' },
    ]
    const stored = { 'p1a-2': 'face-pull', 'p1a-3': 'dead-bug' }
    const workout = workoutOf('A')
    const history = historyOf({ workouts: [workout], programOverrides: edits })
    for (const mode of ['full', 'tester'] as const) {
      for (let minutes = 15; minutes <= 60; minutes += 5) {
        const plain = runner(mode, 'A', minutes, { history })
        const swapped = runner(mode, 'A', minutes, { history, stored })
        expect(swapped.plan.fit, `${mode}, ${minutes} min`).toEqual(plain.plan.fit)
        // Each swap is real wherever its slot still runs: the card is the swapped exercise.
        if (plain.plan.fit.keep.includes('p1a-2')) expect(swapped.runs, `${mode}, ${minutes} min`).toContain('Face pull')
        if (plain.plan.fit.keep.includes('p1a-3')) expect(swapped.plan.chosen['p1a-3'], `${mode}, ${minutes} min`).toBe('dead-bug')
      }
    }
    // The window where fitting after the swaps would show. At 35 minutes the leg curl's slot is kept
    // and the bench press's is cut. Fitted after the swaps, the leg curl's slot (now a pull) would be
    // cut as upper body and the bench press's (now core) kept: a swap would take knee work out.
    const at35 = runner('full', 'A', 35, { history, stored })
    expect(at35.plan.chosen['p1a-2']).toBe('face-pull')
    expect(at35.plan.fit.dropped).toEqual(['p1a-9', 'p1a-4', 'p1a-3', 'p1a-8'])
    expect(at35.plan.fit.keep).toContain('p1a-2')
    expect(at35.runs).toContain('Face pull')
    // A tester's written sets take longer, so the same thing shows at 40 minutes there.
    const tester40 = runner('tester', 'A', 40, { history, stored })
    expect(tester40.plan.chosen['p1a-2']).toBe('face-pull')
    expect(tester40.plan.fit.dropped).toEqual(['p1a-9', 'p1a-4', 'p1a-3', 'p1a-8'])
    expect(tester40.plan.fit.keep).toContain('p1a-2')
  })

  it('once a set is logged the one line left says how many of the session’s own run: an extra already logged stays while the elliptical is cut (PROGRAM-QUESTIONS 273)', () => {
    // 75 minutes at a 60 s rest adds two extras. He logs a set of the first, then raises the rest to 90 s.
    const roomy = runner('full', 'A', 75)
    expect(roomy.plan.fit.added.length).toBe(2)
    expect(fittedWords(roomy.plan.fit, 75, roomy.plan.ownCount)).toBe('Fitted to 75 min: all 9 exercises, and 2 added.')
    const extra = roomy.plan.fit.added[0] as string
    const workout = workoutOf('A')
    const sets = [setOn(workout, extra, roomy.plan.everySlot.find((rs) => rs.plan.slot.id === extra)?.plan.exercise.id ?? '')]
    const slower = runnerPlan('full', { template: templateFor(1, 'A'), workout, settings: { ...settings, restTimerSeconds: 90 }, history: historyOf({ workouts: [workout], setLogs: sets }), gym: gymOf(homeAt), stored: {}, minutes: 75, sets, late: false })
    expect(slower.fit.added).toEqual([extra])
    expect(slower.fit.dropped).toEqual(['p1a-9'])
    expect(fittedWords(slower.fit, 75, slower.ownCount)).toBe('Fitted to 75 min: 8 of 9 exercises, and 1 added.')
  })

  it('the tiers stay above the split in the put-back too: his own added exercise is the last to come back, behind a press or a pull of the program’s (PROGRAM-QUESTIONS 274b, 276d)', () => {
    // Session B with a dumbbell glute bridge added on Program, 40 minutes. The add is cut first, then the
    // shoulder press, the cable row and the core pair. The spare minutes go to the cable row, the last
    // of the program's own that fits; the add, which would have fitted in its place, stays out.
    const added = historyOf({ addedSlots: [{ id: 'added-p1-b-1', templateId: 'p1-b', exerciseId: 'db-glute-bridge', sets: 2, repsMin: 10, repsMax: 12, addedOn: '2026-11-09' }] })
    const lines = todayLines('full', 'B', 40, homeAt, added)
    expect(lines.slice(-2)).toEqual(['In 40 min, 5 of 9 exercises fit (about 40 min, warm-up included).', 'Left out: Dumbbell glute bridge, Seated dumbbell shoulder press, Side plank, Pallof press, standing.'])
    // The same session without the add leaves out the same three of its own.
    expect(leftOut(todayLines('full', 'B', 40))).toBe('Left out: Seated dumbbell shoulder press, Side plank, Pallof press, standing.')
  })

})
