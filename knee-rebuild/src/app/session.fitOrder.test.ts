import { describe, expect, it } from 'vitest'
import { homeLocation } from '../db/migrations.ts'
import type { History } from '../db/repo.ts'
import { program, templateFor } from '../program/program.ts'
import { WINDOW_MAX, WINDOW_MIN, WINDOW_STEP } from '../rules/fitWindow.ts'
import { DEFAULT_KIT, Location, Settings, type ProgramOverride, type SessionLetter, type SetLog, type Workout } from '../schema/index.ts'
import { planSession, sessionExtensions, warmUpFor, windowFit, windowSlots, type Gym } from './session.ts'
import { writtenFit, writtenSession, writtenWindowSlots } from './written.ts'

// "It should cut upper body before knee" (Shawn, Nov 17; PROGRAM-QUESTIONS 274 and 275) through the
// real program: which slots the time window counts as upper body, read from the exercise each slot
// runs today at the gym it runs at, in both planners, and what the minutes then leave out.

const home: Gym = { location: homeLocation(80, program.planetFitness, '2026-11-02', program.equipmentListVersion), kit: DEFAULT_KIT }
/** A hotel gym: no lat pulldown, no seated leg curl, no leg press of either kind, and a 25 lb rack. */
const hotel: Gym = {
  location: Location.parse({
    ...home.location,
    id: 'loc-hotel',
    name: 'Hotel',
    startedFrom: 'empty',
    present: home.location.present.filter((id) => !['lat-pulldown', 'seated-leg-curl', 'seated-leg-press', 'leg-press-45'].includes(id)),
    dumbbellMaxLb: 25,
  }),
  kit: DEFAULT_KIT,
}
const GYMS: readonly [string, Gym][] = [
  ['home', home],
  ['the hotel', hotel],
]

const settingsIn = (phase: number, phaseEnteredWeek: number): Settings =>
  Settings.parse({ injuredSide: program.injuredSide, startDate: program.startDate, dumbbellMax: 80, restTimerSeconds: 60, painPerSet: false, currentPhase: phase, phaseEnteredWeek })
const historyOf = (over: Partial<History> = {}): History => ({ workouts: [], setLogs: [], morningChecks: [], runs: [], gateTests: [], sessionMoves: [], ...over })
const WEEK: Record<number, { week: number; entered: number }> = { 1: { week: 2, entered: 1 }, 2: { week: 5, entered: 4 }, 3: { week: 9, entered: 8 } }
const edit = (slotId: string, substitutionIds: string[]): ProgramOverride => ({ slotId, substitutionIds, editedOn: '2026-11-16' })

interface Case {
  phase: number
  letter: SessionLetter
  history?: History
  gym?: Gym
  chosenExercise?: Record<string, string>
  extend?: boolean
}
const inputOf = (c: Case) => {
  const { week, entered } = WEEK[c.phase] ?? { week: 2, entered: 1 }
  const settings = settingsIn(c.phase, entered)
  return { template: templateFor(c.phase, c.letter), week, settings, history: c.history ?? historyOf(), gym: c.gym ?? home, ...(c.chosenExercise ? { chosenExercise: c.chosenExercise } : {}) }
}
/** The full planner's plan, as the runner and Today make it. */
const full = (c: Case) => {
  const input = inputOf(c)
  return planSession({ ...input, ...(c.extend ? { extend: sessionExtensions(input.template, input.history, input.settings, input.week) } : {}) })
}
/** The tester planner's plan: the session as written. */
const tester = (c: Case) => writtenSession(inputOf(c))

/** "slot exercise" for every slot each planner flags upper body, in session order. */
const upperFull = (c: Case): string[] => {
  const plans = full(c)
  const slots = windowSlots(plans, { ramps: true })
  return plans.filter((_, i) => slots[i]?.upper).map((p) => `${p.slot.id} ${p.prescriptions[0]?.exerciseId ?? p.exercise.id}`)
}
const upperTester = (c: Case): string[] => {
  const plans = tester(c)
  const slots = writtenWindowSlots(plans)
  return plans.filter((_, i) => slots[i]?.upper).map((p) => `${p.slot.id} ${p.exercise.id}`)
}
const flagOf = (slots: readonly { slotId: string; upper: boolean }[], slotId: string): boolean => {
  const slot = slots.find((s) => s.slotId === slotId)
  if (!slot) throw new Error(`no slot ${slotId}`)
  return slot.upper
}

describe('which slots are upper body: the presses and the pulls of every session', () => {
  const table: Record<string, string[]> = {
    '1A': ['p1a-3 db-bench-press', 'p1a-4 lat-pulldown'],
    '1B': ['p1b-3 seated-cable-row', 'p1b-4 seated-db-shoulder-press'],
    '1C': ['p1c-3 assisted-pull-up', 'p1c-4 incline-db-press'],
    '2A': ['p2a-3 db-bench-press', 'p2a-4 lat-pulldown'],
    '2B': ['p2b-3 seated-cable-row', 'p2b-4 seated-db-shoulder-press'],
    '2C': ['p2c-3 assisted-pull-up', 'p2c-4 incline-db-press'],
    '3A': ['p3a-3 db-bench-press', 'p3a-4 lat-pulldown', 'p3a-upper4 face-pull'],
    '3B': ['p3b-3 seated-cable-row', 'p3b-4 seated-db-shoulder-press', 'p3b-upper4 face-pull'],
    '3C': ['p3c-3 assisted-pull-up', 'p3c-4 incline-db-press', 'p3c-upper4 face-pull'],
  }

  it.each(Object.entries(table))('%s at home, in both planners: core, carries and every leg exercise count with the knee work', (key, expected) => {
    const c: Case = { phase: Number(key[0]), letter: key[1] as SessionLetter }
    expect(upperFull(c)).toEqual(expected)
    expect(upperTester(c)).toEqual(expected)
  })

  it('at the hotel the pulldown slot runs the assisted pull-up and is still upper body; the leg curl slot runs the stability-ball curl and still is not', () => {
    const c: Case = { phase: 1, letter: 'A', gym: hotel }
    expect(upperFull(c)).toEqual(['p1a-3 db-bench-press', 'p1a-4 assisted-pull-up'])
    expect(upperTester(c)).toEqual(['p1a-3 db-bench-press', 'p1a-4 assisted-pull-up'])
    expect(full(c).find((p) => p.slot.id === 'p1a-2')?.exercise.id).toBe('stability-ball-leg-curl')
  })

  it.each(GYMS)('at %s, every slot’s flag is the pattern of the exercise it runs there, in every session', (_name, gym) => {
    for (const phase of [1, 2, 3]) {
      for (const letter of ['A', 'B', 'C'] as const) {
        const c: Case = { phase, letter, gym, extend: true }
        const plans = full(c)
        const slots = windowSlots(plans, { ramps: true })
        expect(slots.map((s) => s.slotId)).toEqual(plans.map((p) => p.slot.id))
        plans.forEach((p, i) => {
          const runs = program.exercises.find((e) => e.id === (p.prescriptions[0]?.exerciseId ?? p.exercise.id))
          expect(slots[i]?.upper, `${p.slot.id} runs ${runs?.id}`).toBe(runs?.pattern === 'push' || runs?.pattern === 'pull')
        })
        const written = tester(c)
        writtenWindowSlots(written).forEach((s, i) => {
          const runs = written[i]?.exercise
          expect(s.upper, `${s.slotId} runs ${runs?.id}`).toBe(runs?.pattern === 'push' || runs?.pattern === 'pull')
        })
      }
    }
  })

  it('the extra-time pool carries the flag too: its presses and pulls are upper body, its leg work is not', () => {
    const plans = full({ phase: 1, letter: 'A', extend: true })
    const slots = windowSlots(plans, { ramps: true })
    expect(flagOf(slots, 'extra-p1b-1')).toBe(false)
    expect(flagOf(slots, 'extra-p1b-3')).toBe(true)
    expect(flagOf(slots, 'extra-p1b-4')).toBe(true)
  })
})

describe('the flag follows the exercise run today, never the template’s default', () => {
  // Program edits that put an exercise of the other kind on a slot's list: a pull on the leg curl's, a core exercise on the pulldown's.
  const edited = historyOf({ programOverrides: [edit('p1a-2', ['face-pull']), edit('p1a-4', ['dead-bug'])] })

  it('the gym’s substitution: at home both slots run their own exercise; at the hotel each runs the other kind, and the flag goes with it', () => {
    for (const slotsOf of [(gym: Gym) => windowSlots(full({ phase: 1, letter: 'A', history: edited, gym }), { ramps: true }), (gym: Gym) => writtenWindowSlots(tester({ phase: 1, letter: 'A', history: edited, gym }))]) {
      expect(flagOf(slotsOf(home), 'p1a-2')).toBe(false) // seated leg curl
      expect(flagOf(slotsOf(home), 'p1a-4')).toBe(true) // lat pulldown
      expect(flagOf(slotsOf(hotel), 'p1a-2')).toBe(true) // no seated leg curl here: the face pull runs
      expect(flagOf(slotsOf(hotel), 'p1a-4')).toBe(false) // no lat pulldown here: the dead bug runs
    }
    expect(full({ phase: 1, letter: 'A', history: edited, gym: hotel }).find((p) => p.slot.id === 'p1a-2')?.exercise.id).toBe('face-pull')
    expect(tester({ phase: 1, letter: 'A', history: edited, gym: hotel }).find((p) => p.slot.id === 'p1a-4')?.exercise.id).toBe('dead-bug')
  })

  it('a plan made with a swap is read as it stands: the slot is what the swap runs, in both planners (the runner never hands the fit such a plan: PROGRAM-QUESTIONS 275)', () => {
    const swapped: Case = { phase: 1, letter: 'A', history: edited, chosenExercise: { 'p1a-2': 'face-pull', 'p1a-4': 'dead-bug' } }
    for (const slots of [windowSlots(full(swapped), { ramps: true }), writtenWindowSlots(tester(swapped))]) {
      expect(flagOf(slots, 'p1a-2')).toBe(true)
      expect(flagOf(slots, 'p1a-4')).toBe(false)
      expect(flagOf(slots, 'p1a-3')).toBe(true)
    }
  })

  it('a swap inside the same kind changes nothing: the pulldown swapped for the assisted pull-up is still upper body', () => {
    const swapped: Case = { phase: 1, letter: 'A', chosenExercise: { 'p1a-4': 'assisted-pull-up', 'p1a-1': 'goblet-squat-bench' } }
    expect(upperFull(swapped)).toEqual(['p1a-3 db-bench-press', 'p1a-4 assisted-pull-up'])
    expect(upperTester(swapped)).toEqual(['p1a-3 db-bench-press', 'p1a-4 assisted-pull-up'])
  })

  it('a rack move: the bench press past the hotel’s 25 lb rack runs what the prescription moved to, and the flag reads that', () => {
    const workout: Workout = { id: 'w1', date: '2026-11-02', templateId: 'p1-a', phase: 1, week: 1, isDeload: false, status: 'finished' }
    const sets: SetLog[] = [1, 2, 3].map((n) => ({ id: `w1-p1a-3-${n}`, workoutId: 'w1', slotId: 'p1a-3', exerciseId: 'db-bench-press', setNumber: n, side: 'both', load: 40, loadUnit: 'lb', reps: 10, stopped: false, rpe: 7, painDuring: 1 }))
    const toMachine = historyOf({ workouts: [workout], setLogs: sets })
    const moved = full({ phase: 1, letter: 'A', history: toMachine, gym: hotel }).find((p) => p.slot.id === 'p1a-3')
    expect(moved?.prescriptions[0]).toMatchObject({ exerciseId: 'chest-press-machine', rackMoved: true })
    expect(flagOf(windowSlots(full({ phase: 1, letter: 'A', history: toMachine, gym: hotel }), { ramps: true }), 'p1a-3')).toBe(true)
    // With a core exercise next on the edited list, the same move lands on it, and the slot is no longer upper body.
    const toCore = historyOf({ workouts: [workout], setLogs: sets, programOverrides: [edit('p1a-3', ['cable-crunch'])] })
    const plans = full({ phase: 1, letter: 'A', history: toCore, gym: hotel })
    expect(plans.find((p) => p.slot.id === 'p1a-3')?.prescriptions[0]).toMatchObject({ exerciseId: 'cable-crunch', rackMoved: true })
    expect(flagOf(windowSlots(plans, { ramps: true }), 'p1a-3')).toBe(false)
  })
})

describe('what the minutes leave out, through the real program', () => {
  const windows: number[] = []
  for (let m = WINDOW_MIN; m <= WINDOW_MAX; m += WINDOW_STEP) windows.push(m)
  const fullFit = (c: Case, minutes: number | null, logged?: ReadonlySet<string>) =>
    windowFit(full({ ...c, extend: true }), 60, minutes, { warmUpMinutes: warmUpFor(c.phase, c.gym ?? home).total, ramps: true, ...(logged ? { logged } : {}) })
  const testerFit = (c: Case, minutes: number | null) => writtenFit(tester(c), 60, minutes, { warmUpMinutes: warmUpFor(c.phase, c.gym ?? home).total })

  // The whole order each session is cut in: the optional ones, then the pulls and presses from the last backwards, then the rest from the end backwards.
  const order: Record<string, string[]> = {
    '1A': ['p1a-9', 'p1a-4', 'p1a-3', 'p1a-8', 'p1a-5', 'p1a-6', 'p1a-7', 'p1a-2'],
    '1B': ['p1b-4', 'p1b-3', 'p1b-7', 'p1b-8', 'p1b-6', 'p1b-5', 'p1b-2'],
    '1C': ['p1c-4', 'p1c-3', 'p1c-8', 'p1c-7', 'p1c-6', 'p1c-5', 'p1c-2'],
  }

  it.each(Object.entries(order))('Phase %s: at every minutes setting, what is left out is named in one order, upper body before knee work, in both planners and at both gyms', (key, expected) => {
    for (const [name, gym] of GYMS) {
      const c: Case = { phase: Number(key[0]), letter: key[1] as SessionLetter, gym }
      // With the fewest minutes nothing is spare, so everything that can go is out: the whole order.
      expect(fullFit(c, WINDOW_MIN).dropped, name).toEqual(expected)
      expect(testerFit(c, WINDOW_MIN).dropped, name).toEqual(expected)
      for (const minutes of windows) {
        // Never rearranged. It is not always the front of the order: an exercise goes back when the cut leaves it room (PROGRAM-QUESTIONS 276).
        for (const fit of [fullFit(c, minutes), testerFit(c, minutes)]) expect(fit.dropped, `${name}, ${minutes} min`).toEqual(expected.filter((id) => fit.dropped.includes(id)))
      }
    }
  })

  // What each Phase 1 session leaves out at home, by the minutes given, in the full planner: the upper body goes first, and what the cut leaves spare is refilled.
  const leftOutAt: Record<string, Record<number, string[]>> = {
    '1A': {
      25: ['p1a-9', 'p1a-4', 'p1a-3', 'p1a-8', 'p1a-5', 'p1a-6', 'p1a-7'],
      // The circuit (5-6-7) is the last cut and leaves 7 minutes: the dead bug goes back into them, and the bench press after it would not fit.
      30: ['p1a-9', 'p1a-4', 'p1a-3', 'p1a-5', 'p1a-6', 'p1a-7'],
      35: ['p1a-9', 'p1a-4', 'p1a-3', 'p1a-8'],
      40: ['p1a-9', 'p1a-4', 'p1a-3'],
      45: ['p1a-9', 'p1a-4', 'p1a-3'],
      50: ['p1a-9', 'p1a-4'],
      55: ['p1a-9'],
      65: [],
    },
    '1B': {
      30: ['p1b-4', 'p1b-3', 'p1b-7', 'p1b-8', 'p1b-6'],
      35: ['p1b-4', 'p1b-3', 'p1b-7', 'p1b-8'],
      // The core pair (7-8) is cut and can't go back; the cable row can, into minutes no knee exercise left out could use.
      40: ['p1b-4', 'p1b-7', 'p1b-8'],
      45: ['p1b-4', 'p1b-3'],
      50: ['p1b-4'],
      55: [],
    },
    '1C': {
      30: ['p1c-4', 'p1c-3', 'p1c-8', 'p1c-7', 'p1c-6', 'p1c-5'],
      40: ['p1c-4', 'p1c-3', 'p1c-8', 'p1c-7'],
      45: ['p1c-4', 'p1c-3', 'p1c-8'],
      50: ['p1c-4', 'p1c-3', 'p1c-8'],
      55: ['p1c-4', 'p1c-3'],
      60: ['p1c-4'],
      65: [],
    },
  }

  it.each(Object.entries(leftOutAt))('Phase %s at home, by the minutes: the upper body first, and the spare minutes refilled', (key, byMinutes) => {
    const c: Case = { phase: Number(key[0]), letter: key[1] as SessionLetter }
    for (const [minutes, expected] of Object.entries(byMinutes)) {
      const fit = fullFit(c, Number(minutes))
      expect(fit.dropped, `${minutes} min`).toEqual(expected)
      expect(fit.fits, `${minutes} min`).toBe(true)
      expect(fit.keptMinutes, `${minutes} min`).toBeLessThanOrEqual(Number(minutes))
    }
  })

  it('Phase 2, Session A in 50 minutes: the circuit can’t fit, so its minutes go to the dead bug and the bench press rather than to nothing', () => {
    // Upper body first and nothing put back would stop at p2a-1 and p2a-2: 34 of the 50 minutes. Before Nov 17 this kept p2a-1 to p2a-4, 46 minutes.
    const fit = fullFit({ phase: 2, letter: 'A' }, 50)
    expect(fit.dropped).toEqual(['p2a-9', 'p2a-4', 'p2a-5', 'p2a-6', 'p2a-7'])
    expect(fit.keep).toEqual(['p2a-1', 'p2a-2', 'p2a-3', 'p2a-8'])
    expect(fit.keptMinutes).toBe(46)
    // Ten minutes more and the circuit fits: the knee work is whole and both upper-body exercises are out.
    const more = fullFit({ phase: 2, letter: 'A' }, 60)
    expect(more.dropped).toEqual(['p2a-9', 'p2a-4', 'p2a-3'])
    expect(more.keptMinutes).toBe(58)
  })

  it('Session A in 40 minutes at home: the elliptical, the pulldown and the bench press go; every knee exercise stays', () => {
    const fit = fullFit({ phase: 1, letter: 'A' }, 40)
    expect(fit.dropped).toEqual(['p1a-9', 'p1a-4', 'p1a-3'])
    expect(fit.keep).toEqual(['p1a-1', 'p1a-2', 'p1a-5', 'p1a-6', 'p1a-7', 'p1a-8'])
    expect(fit.fits).toBe(true)
  })

  it('Session C in 45 minutes: the incline press and the assisted pull-up go, and the back extension and the carry are kept where those two used to be', () => {
    // Before Nov 17 this kept p1c-1 to p1c-5 (44 minutes) and left out p1c-8, p1c-7 and p1c-6.
    const fit = fullFit({ phase: 1, letter: 'C' }, 45)
    expect(fit.dropped).toEqual(['p1c-4', 'p1c-3', 'p1c-8'])
    expect(fit.keep).toEqual(['p1c-1', 'p1c-2', 'p1c-5', 'p1c-6', 'p1c-7'])
    expect(fit.keptMinutes).toBe(45)
    expect(fit.fits).toBe(true)
  })

  it('an upper-body exercise with a set logged stays, and the cut goes on to the next in the order', () => {
    const fit = fullFit({ phase: 1, letter: 'A' }, WINDOW_MIN, new Set(['p1a-4']))
    expect(fit.dropped).toEqual(['p1a-9', 'p1a-3', 'p1a-8', 'p1a-5', 'p1a-6', 'p1a-7', 'p1a-2'])
    expect(fit.keep).toEqual(['p1a-1', 'p1a-4'])
  })

  it('handed a plan made with swaps, the cut follows it: the pulldown slot swapped to core moves back with the knee work, the leg curl slot swapped to a pull goes first (not a path a screen takes: PROGRAM-QUESTIONS 275)', () => {
    const edited = historyOf({ programOverrides: [edit('p1a-2', ['face-pull']), edit('p1a-4', ['dead-bug'])] })
    const c: Case = { phase: 1, letter: 'A', history: edited, chosenExercise: { 'p1a-2': 'face-pull', 'p1a-4': 'dead-bug' } }
    const expected = ['p1a-9', 'p1a-3', 'p1a-2', 'p1a-8', 'p1a-5', 'p1a-6', 'p1a-7', 'p1a-4']
    expect(windowFit(full(c), 60, WINDOW_MIN, { warmUpMinutes: 10, ramps: true }).dropped).toEqual(expected)
    expect(writtenFit(tester(c), 60, WINDOW_MIN, { warmUpMinutes: 10 }).dropped).toEqual(expected)
  })

  it('the full session is untouched: with no minutes given nothing is left out, in either planner', () => {
    for (const letter of ['A', 'B', 'C'] as const) {
      expect(fullFit({ phase: 1, letter }, null).dropped).toEqual([])
      expect(testerFit({ phase: 1, letter }, null).dropped).toEqual([])
    }
  })
})
