import { describe, expect, it } from 'vitest'
import { healthOffers, healthSpan, liftStanding, sameOuting, withHeartRate, type HealthContext, type HealthWorkout } from './healthImport.ts'
import { program as PROGRAM } from '../program/program.ts'
import { lateLift } from './retro.ts'

const ctx = (patch: Partial<HealthContext> = {}): HealthContext => ({
  timeZone: 'America/New_York',
  dates: ['2026-12-21', '2026-12-22', '2026-12-23'],
  scheduledRun: (date) => (date === '2026-12-23' ? 'long' : null),
  runs: [],
  liftOn: () => 'loggable',
  liftDays: new Set(),
  ...patch,
})
const workout = (patch: Partial<HealthWorkout> = {}): HealthWorkout => ({
  platformId: 'A1',
  workoutType: 'running',
  duration: 1810,
  totalDistance: 4989,
  startDate: '2026-12-22T12:00:00.000Z',
  endDate: '2026-12-22T12:31:00.000Z',
  sourceName: 'Shawn’s Apple Watch',
  ...patch,
})
const only = (w: HealthWorkout, c = ctx()) => healthOffers([w], c).offers[0]

describe('healthOffers', () => {
  it('a run opens the logger with its day, miles and time, and never an effort or a note', () => {
    expect(only(workout())).toEqual({
      kind: 'run',
      id: 'A1',
      draft: { date: '2026-12-22', type: 'easy', miles: 3.1, minutes: 1810 / 60, rpe: null, avgHr: null, maxHr: null, stravaUrl: '', notes: '' },
      from: '2026-12-22T12:00:00.000Z',
      to: '2026-12-22T12:31:00.000Z',
      source: 'Shawn’s Apple Watch',
      typeGuessed: true,
      noDistance: false,
      alreadyLogged: false,
    })
  })

  it('takes the planned run’s type, and then it is no guess', () => {
    expect(only(workout({ startDate: '2026-12-23T12:00:00.000Z' }))).toMatchObject({ draft: { type: 'long' }, typeGuessed: false })
  })

  it('belongs to the day it started in the user’s time zone, whatever day it was in UTC', () => {
    const late = workout({ startDate: '2026-12-23T03:30:00.000Z' })
    expect(only(late)).toMatchObject({ draft: { date: '2026-12-22' } })
    expect(only(late, ctx({ timeZone: 'Europe/London' }))).toMatchObject({ draft: { date: '2026-12-23' } })
  })

  it('a run with no distance holds 0 miles and says so', () => {
    const { totalDistance: _, ...bare } = workout()
    expect(only(bare)).toMatchObject({ draft: { miles: 0 }, noDistance: true })
    expect(only(workout({ totalDistance: Number.NaN }))).toMatchObject({ draft: { miles: 0 }, noDistance: true })
  })

  it('elliptical and rowing are the swaps, at no miles, with nothing missing', () => {
    expect(only(workout({ workoutType: 'elliptical' }))).toMatchObject({ draft: { type: 'elliptical-swap', miles: 0 }, typeGuessed: false, noDistance: false })
    expect(only(workout({ workoutType: 'rowing' }))).toMatchObject({ draft: { type: 'rower-swap', miles: 0 } })
  })

  it('a strength workout points at its day, unless a lift is already logged there', () => {
    const lift = workout({ workoutType: 'strengthTraining' })
    expect(only(lift)).toEqual({ kind: 'lift', id: 'A1', date: '2026-12-22', source: 'Shawn’s Apple Watch', standing: 'loggable' })
    expect(healthOffers([lift], ctx({ liftOn: () => 'unplanned' })).offers[0]).toMatchObject({ kind: 'lift', standing: 'unplanned' })
    expect(healthOffers([lift], ctx({ liftDays: new Set(['2026-12-22']) }))).toEqual({ offers: [], leftOut: 0 })
  })

  it('counts what the program doesn’t log, and drops days that can’t be logged and unreadable dates', () => {
    const list = [workout({ workoutType: 'walking' }), workout({ workoutType: 'cycling' }), workout({ startDate: '2026-12-10T12:00:00.000Z' }), workout({ startDate: 'x' })]
    expect(healthOffers(list, ctx())).toEqual({ offers: [], leftOut: 2 })
  })

  it('lists newest first', () => {
    const { offers } = healthOffers([workout({ platformId: 'old', startDate: '2026-12-21T12:00:00.000Z' }), workout({ platformId: 'new' })], ctx())
    expect(offers.map((o) => o.id)).toEqual(['new', 'old'])
  })

  it('marks a run already logged, by hand or through Strava, and still offers it', () => {
    const runs = [{ date: '2026-12-22', type: 'long' as const, miles: 3.1, minutes: 33 }]
    expect(only(workout(), ctx({ runs }))).toMatchObject({ kind: 'run', alreadyLogged: true })
  })
})

describe('sameOuting', () => {
  const draft = { date: '2026-12-22', type: 'easy' as const, miles: 3.1, minutes: 30 }
  it('the same day with about the same time or distance', () => {
    expect(sameOuting(draft, { ...draft, miles: 2, minutes: 31 })).toBe(true)
    expect(sameOuting(draft, { ...draft, miles: 3.15, minutes: 40 })).toBe(true)
    expect(sameOuting(draft, { ...draft, miles: 2, minutes: 40 })).toBe(false)
    expect(sameOuting(draft, { ...draft, date: '2026-12-21' })).toBe(false)
  })
  it('a run is never a swap, nor one swap the other; two with no distance match on time alone', () => {
    expect(sameOuting(draft, { ...draft, type: 'rower-swap' })).toBe(false)
    expect(sameOuting({ ...draft, type: 'elliptical-swap', miles: 0 }, { ...draft, type: 'rower-swap', miles: 0 })).toBe(false)
    expect(sameOuting({ ...draft, type: 'rower-swap', miles: 0 }, { ...draft, type: 'rower-swap', miles: 0, minutes: 50 })).toBe(false)
  })
})

describe('withHeartRate', () => {
  const draft = { date: '2026-12-22', type: 'easy' as const, miles: 3, minutes: 30, rpe: null, avgHr: null, maxHr: null, stravaUrl: '', notes: '' }
  it('rounds, and drops a misread rather than clamping it', () => {
    expect(withHeartRate(draft, { average: 151.4, max: 172 })).toEqual({ ...draft, avgHr: 151, maxHr: 172 })
    expect(withHeartRate(draft, { average: 151.4, max: 300 })).toEqual({ ...draft, avgHr: 151 })
  })
  it('none is none, never 0', () => {
    expect(withHeartRate(draft, null)).toEqual(draft)
    expect(withHeartRate(draft, {})).toEqual(draft)
  })
})

describe('healthSpan', () => {
  it('starts a day early, with the milliseconds the plugin’s date parser insists on', () => {
    expect(healthSpan(['2026-12-21', '2026-12-22'], new Date('2026-12-22T15:00:00Z'))).toEqual({ startDate: '2026-12-20T00:00:00.000Z', endDate: '2026-12-22T15:00:00.000Z' })
    expect(healthSpan([], new Date())).toBeNull()
  })
})

describe('liftStanding', () => {
  // Week 5 starts Monday, Nov 30; the phase began with it.
  const at = (date: string, patch = {}) =>
    liftStanding({ date, today: '2026-12-01', startDate: '2026-11-02', currentPhase: 2, phaseEnteredWeek: 5, letter: 'A', templates: [{ phase: 2, letter: 'A' }], ...patch })
  it('a lift day in this phase can be logged, today included', () => {
    expect(at('2026-11-30')).toBe('loggable')
    expect(at('2026-12-01')).toBe('loggable')
  })
  it('a lift day before the phase began cannot, though it is inside the 14 days', () => {
    expect(at('2026-11-27')).toBe('other-phase')
    expect(at('2026-11-27', { phaseEnteredWeek: 1 })).toBe('loggable')
  })
  it('nor can one the phase has no session written for, or a day with no lift', () => {
    expect(at('2026-11-30', { letter: 'C' })).toBe('other-phase')
    expect(at('2026-11-30', { letter: null })).toBe('unplanned')
  })
  it('agrees with lateLift, which has the last word on a past day', () => {
    for (const date of ['2026-11-20', '2026-11-27', '2026-11-30']) {
      for (const letter of ['A', 'C', null] as const) {
        const made = lateLift({ date, today: '2026-12-01', startDate: '2026-11-02', currentPhase: PROGRAM.templates[0]?.phase ?? 1, phaseEnteredWeek: 5, letter, templates: PROGRAM.templates, workouts: [], locationId: 'gym' })
        const standing = liftStanding({ date, today: '2026-12-01', startDate: '2026-11-02', currentPhase: PROGRAM.templates[0]?.phase ?? 1, phaseEnteredWeek: 5, letter, templates: PROGRAM.templates })
        expect(standing === 'loggable', `${date} ${letter}`).toBe(made.ok)
      }
    }
  })
})
