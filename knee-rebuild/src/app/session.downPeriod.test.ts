import { describe, expect, it } from 'vitest'
import { homeLocation } from '../db/migrations.ts'
import type { History } from '../db/repo.ts'
import { program, templateFor } from '../program/program.ts'
import { endedEarly, newDownPeriod } from '../rules/downPeriod.ts'
import { DEFAULT_KIT, Settings, type DownPeriod, type MorningCheck, type SetLog, type Workout } from '../schema/index.ts'
import { phaseWeekFor, planSession, sessionExtensions, type Gym } from './session.ts'

/*
 * A down period through the real program (Batch E, PROGRAM-QUESTIONS 181 to 188): the pause enters
 * planSession by the day planned (Today's, the runner's workout date, the Preview's, the Morning
 * check's next session). The phase-week bands are not held (Shawn's Nov 17 decision, "Nothing
 * should freeze progression"): a day's slots and its extra-time pool are the calendar's, inside a
 * period and after it, while the loads still pause.
 */

const home: Gym = { location: homeLocation(200, program.planetFitness, '2026-11-02', program.equipmentListVersion), kit: DEFAULT_KIT }
const settingsIn = (phase = 1, phaseEnteredWeek = 1): Settings =>
  Settings.parse({ injuredSide: program.injuredSide, startDate: program.startDate, dumbbellMax: 80, restTimerSeconds: 60, painPerSet: false, currentPhase: phase, phaseEnteredWeek })
const AT = '2026-11-14T13:00:00.000Z'
/** P1: declared Sat Nov 14 for 7 days, to Fri Nov 20. */
const P1 = newDownPeriod({ today: '2026-11-14', days: 7, declaredAt: AT })

const lift = (date: string, templateId: string, week: number): Workout => ({ id: `${date}-${templateId}`, date, templateId, phase: 1, week, isDeload: false, status: 'finished' })
const sets = (w: Workout, slotId: string, exerciseId: string, load: number, reps = 12): SetLog[] =>
  [1, 2, 3].map((n) => ({ id: `${w.id}:${slotId}:both:${n}`, workoutId: w.id, slotId, exerciseId, setNumber: n, side: 'both', load, loadUnit: 'lb', reps, rpe: 7, painDuring: 1, stopped: false }))
const cleanMorning = (date: string): MorningCheck => ({ id: `mc-${date}`, date, appliesTo: null, stiffnessUnder30Min: true, worseThanYesterday: false, visibleSwelling: false, warmth: false, painChangePoints: 0, redFlags: [] })

/** P1-A's leg press at 90 lb, 3 × 12, clean on Tue Nov 3 and Tue Nov 10 (worked example 1); P1-B's box squat clean on Thu Nov 5 and Nov 12. */
function history(downPeriods: DownPeriod[] = []): History {
  const a1 = lift('2026-11-03', 'p1-a', 1)
  const a2 = lift('2026-11-10', 'p1-a', 2)
  const b1 = lift('2026-11-05', 'p1-b', 1)
  const b2 = lift('2026-11-12', 'p1-b', 2)
  return {
    workouts: [a1, b1, a2, b2],
    setLogs: [...sets(a1, 'p1a-1', 'leg-press', 90), ...sets(a2, 'p1a-1', 'leg-press', 90), ...sets(b1, 'p1b-1', 'smith-box-squat', 60), ...sets(b2, 'p1b-1', 'smith-box-squat', 60)],
    morningChecks: ['2026-11-04', '2026-11-06', '2026-11-11', '2026-11-13'].map(cleanMorning),
    runs: [],
    gateTests: [],
    sessionMoves: [],
    downPeriods,
  }
}

const slotOf = (plans: ReturnType<typeof planSession>, id: string) => {
  const plan = plans.find((p) => p.slot.id === id)
  if (!plan) throw new Error(`no slot ${id}`)
  return plan.prescriptions[0]
}

describe('the pause enters planSession by the day planned', () => {
  const planA = (before: string | undefined, periods: DownPeriod[], over: { pauseDate?: string; week?: number } = {}) =>
    planSession({ template: templateFor(1, 'A'), week: over.week ?? 3, settings: settingsIn(), history: history(periods), gym: home, ...(before ? { before } : {}), ...(over.pauseDate ? { pauseDate: over.pauseDate } : {}) })

  it('worked example 1: Tue Nov 17 inside P1, the leg press repeats 90 × 12 instead of stepping to 95 × 10', () => {
    expect(slotOf(planA('2026-11-17', []), 'p1a-1')).toMatchObject({ load: 95, repsTarget: 10, basis: 'progress-load' })
    const paused = slotOf(planA('2026-11-17', [P1]), 'p1a-1')
    expect(paused).toMatchObject({ load: 90, repsTarget: 12, sets: 3, basis: 'paused' })
    expect(paused?.note).toBe('Clean twice: same load, same target. Down period: progression paused until Friday Nov 20.')
  })

  it('a deload week inside a period deloads; the pause adds nothing', () => {
    const p2 = newDownPeriod({ today: '2026-11-23', days: 5, declaredAt: AT })
    expect(planA('2026-11-24', [p2], { week: 4 })).toEqual(planA('2026-11-24', [], { week: 4 }))
    expect(slotOf(planA('2026-11-24', [p2], { week: 4 }), 'p1a-1')).toMatchObject({ basis: 'deload', sets: 2, load: 90 })
  })

  it('a late-logged day inside the period pauses as that day; one before it does not', () => {
    const planB = (before: string, week: number) => planSession({ template: templateFor(1, 'B'), week, settings: settingsIn(), history: history([P1]), gym: home, before })
    expect(slotOf(planB('2026-11-19', 3), 'p1b-1')).toMatchObject({ load: 60, basis: 'paused' })
    // Thu Nov 12, before P1, plans from Nov 5 alone: clean once.
    expect(slotOf(planB('2026-11-12', 2), 'p1b-1')?.basis).toBe('same')
  })

  it('ended early, the day it was ended stays paused, and the next day plans as normal', () => {
    const ended = endedEarly(P1, '2026-11-17')
    const today = slotOf(planA('2026-11-17', [ended]), 'p1a-1')
    expect(today).toMatchObject({ basis: 'paused' })
    expect(today?.note).toBe('Clean twice: same load, same target. Down period: progression paused until Tuesday Nov 17.')
    expect(slotOf(planA('2026-11-18', [ended]), 'p1a-1')?.basis).toBe('progress-load')
  })

  it('the Morning check’s next session pauses by its own day, planned from every record', () => {
    expect(slotOf(planA(undefined, [P1], { pauseDate: '2026-11-17' }), 'p1a-1')?.basis).toBe('paused')
    expect(slotOf(planA(undefined, [P1], { pauseDate: '2026-11-24', week: 4 }), 'p1a-1')?.basis).toBe('deload')
    expect(slotOf(planA(undefined, [P1]), 'p1a-1')?.basis).toBe('progress-load')
  })

  it('outside every period the plan is the same with or without them', () => {
    for (const before of ['2026-11-12', '2026-11-13', '2026-11-21', '2026-11-30']) {
      expect(planA(before, [P1])).toEqual(planA(before, []))
    }
  })
})

describe('the phase-week bands follow the calendar through a down period (Nov 17 decision, PROGRAM-QUESTIONS 188)', () => {
  // Phase 3 entered in week 8 (Mon Dec 21): its phase week 3 starts Mon Jan 4, 2027, when the single-leg plyo arrives.
  const settings = settingsIn(3, 8)
  const empty: History = { workouts: [], setLogs: [], morningChecks: [], runs: [], gateTests: [], sessionMoves: [] }
  const plyo = (h: History, before: string, week = 10) =>
    planSession({ template: templateFor(3, 'A'), week, settings, history: h, gym: home, before })
      .map((p) => p.slot.id)
      .filter((id) => id.includes('plyo'))
  const twoLegged = ['p3a-plyo-1', 'p3a-plyo-2', 'p3a-plyo-3']
  const singleLeg = ['p3a-plyo-4', 'p3a-plyo-5', 'p3a-plyo-6', 'p3a-plyo-7']
  const third = ['p3a-plyo-8', 'p3a-plyo-9', 'p3a-plyo-10', 'p3a-plyo-11']
  /** P5: Sat Jan 2 to Fri Jan 8, 2027, over the Monday phase week 3 starts on. */
  const p5 = newDownPeriod({ today: '2027-01-02', days: 7, declaredAt: AT })

  it('a period over a band boundary: the single-leg plyo arrives on the calendar’s week, inside the period and after it', () => {
    const h = { ...empty, downPeriods: [p5] }
    // Sat Jan 2, the day it is declared, is still phase week 2.
    expect(plyo(h, '2027-01-02', 9)).toEqual(twoLegged)
    // Tue Jan 5 and Sat Jan 9 are phase week 3 on the calendar: the period delays nothing.
    for (const [date, week] of [['2027-01-05', 10], ['2027-01-08', 10], ['2027-01-09', 10], ['2027-01-12', 11]] as const) {
      expect(plyo(h, date, week), date).toEqual(singleLeg)
      expect(plyo(h, date, week), date).toEqual(plyo(empty, date, week))
    }
  })

  it('a 14-day period over phase weeks 3 and 4 delays nothing band-driven: the third band runs from phase week 5', () => {
    // From Mon Jan 4 (phase week 3) or Sun Jan 3 (phase week 2), 14 days.
    for (const start of ['2027-01-04', '2027-01-03']) {
      const long = { ...empty, downPeriods: [newDownPeriod({ today: start, days: 14, declaredAt: AT })] }
      // Inside it, phase weeks 3 and 4 run the single-leg band.
      expect(plyo(long, '2027-01-05', 10), start).toEqual(singleLeg)
      expect(plyo(long, '2027-01-12', 11), start).toEqual(singleLeg)
      // Tue Jan 19 (week 12, phase week 5), the first A after it, runs the repeat hops and the 45° cuts, as with no period.
      expect(plyo(long, '2027-01-19', 12), start).toEqual(third)
      expect(plyo(long, '2027-01-26', 13), start).toEqual(third)
    }
    expect(plyo(empty, '2027-01-19', 12)).toEqual(third)
  })

  it('every day’s slots are the same with and without a period, whatever the rows (overlapping, back to back, ended early)', () => {
    const rows: DownPeriod[] = [
      p5,
      newDownPeriod({ today: '2027-01-09', days: 14, declaredAt: AT }),
      endedEarly(newDownPeriod({ today: '2026-12-26', days: 7, declaredAt: AT }), '2026-12-28'),
    ]
    for (const [date, week] of [['2026-12-22', 8], ['2026-12-29', 9], ['2027-01-05', 10], ['2027-01-12', 11], ['2027-01-19', 12], ['2027-01-26', 13], ['2027-02-02', 14]] as const) {
      const ids = (h: History) => planSession({ template: templateFor(3, 'A'), week, settings, history: h, gym: home, before: date }).map((p) => p.slot.id)
      expect(ids({ ...empty, downPeriods: rows }), date).toEqual(ids(empty))
    }
  })

  it('the extra-time pool and the week of the phase read the calendar, period or not', () => {
    const h = { ...empty, downPeriods: [p5] }
    expect(phaseWeekFor(10, settings)).toBe(3)
    expect(phaseWeekFor(9, settings)).toBe(2)
    // Before the phase's own week (a late log), week 1.
    expect(phaseWeekFor(7, settings)).toBe(1)
    // The pool takes the program week and no date, so no period can reach it. (The seed's pool is the same in every
    // week of a phase: its banded slots are plyo and prep, which the pool leaves out; src/rules/extensions.test.ts
    // holds the week band on a made-up template.)
    expect(sessionExtensions(templateFor(3, 'A'), h, settings, 10)).toEqual(sessionExtensions(templateFor(3, 'A'), empty, settings, 10))
    expect(sessionExtensions.length).toBe(4)
  })
})

describe('the bands move, the loads still pause (what the Nov 17 decision did not change)', () => {
  // Phase 3 entered in week 5 (Mon Nov 30): its phase week 3 is week 7, from Mon Dec 14. Not a deload week.
  const settings = settingsIn(3, 5)
  const a = (date: string, week: number): Workout => ({ id: `${date}-p3-a`, date, templateId: 'p3-a', phase: 3, week, isDeload: false, status: 'finished' })
  const press = (w: Workout): SetLog[] =>
    [1, 2, 3, 4].map((n) => ({ id: `${w.id}:p3a-1:both:${n}`, workoutId: w.id, slotId: 'p3a-1', exerciseId: 'leg-press', setNumber: n, side: 'both', load: 180, loadUnit: 'lb', reps: 8, rpe: 7, painDuring: 1, stopped: false }))
  const a1 = a('2026-12-01', 5)
  const a2 = a('2026-12-08', 6)
  /** The leg press clean twice at the top of its range, 180 lb × 8, on Tue Dec 1 and Tue Dec 8. */
  const h = (downPeriods: DownPeriod[]): History => ({
    workouts: [a1, a2],
    setLogs: [...press(a1), ...press(a2)],
    morningChecks: ['2026-12-02', '2026-12-09'].map(cleanMorning),
    runs: [],
    gateTests: [],
    sessionMoves: [],
    downPeriods,
  })
  /** Sat Dec 12 to Fri Dec 18: over Mon Dec 14, where phase week 3 starts. */
  const period = newDownPeriod({ today: '2026-12-12', days: 7, declaredAt: AT })
  const plan = (periods: DownPeriod[]) => planSession({ template: templateFor(3, 'A'), week: 7, settings, history: h(periods), gym: home, before: '2026-12-15' })

  it('Tue Dec 15, inside the period, in phase week 3: the single-leg band runs and the leg press repeats 180 × 8', () => {
    const paused = plan([period])
    const free = plan([])
    // The band is the calendar's: the same slots as with no period.
    expect(paused.map((p) => p.slot.id)).toEqual(free.map((p) => p.slot.id))
    expect(paused.map((p) => p.slot.id).filter((id) => id.includes('plyo'))).toEqual(['p3a-plyo-4', 'p3a-plyo-5', 'p3a-plyo-6', 'p3a-plyo-7'])
    // The load is held: clean twice repeats, and says why.
    expect(slotOf(free, 'p3a-1')).toMatchObject({ basis: 'progress-load', repsTarget: 6 })
    expect(slotOf(free, 'p3a-1')?.load).toBeGreaterThan(180)
    expect(slotOf(paused, 'p3a-1')).toMatchObject({ load: 180, repsTarget: 8, sets: 4, basis: 'paused' })
    expect(slotOf(paused, 'p3a-1')?.note).toContain('Down period: progression paused until Friday Dec 18.')
    // A band that arrives inside the period is a first time, which a pause can't make easier (PROGRAM-QUESTIONS 188).
    expect(slotOf(paused, 'p3a-plyo-4')).toEqual(slotOf(free, 'p3a-plyo-4'))
    expect(slotOf(paused, 'p3a-plyo-4')?.basis).not.toBe('paused')
  })
})
