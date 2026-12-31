import { describe, expect, it } from 'vitest'
import { PLANET_FITNESS_LOCATION_ID, type Location, type Workout } from '../schema/index.ts'
import { gymForNewLift, gymToOffer, lastLoggedGym, liftGym, runSwapGym, swapCallAt } from './gymDay.ts'

const home: Location = {
  id: PLANET_FITNESS_LOCATION_ID,
  name: 'Planet Fitness',
  present: ['smith-machine', 'seated-leg-press', 'elliptical', 'rower'],
  dumbbellMaxLb: 80,
  startedFrom: 'planet-fitness',
  listVersion: 1,
  extras: [],
  markedOff: [],
  createdOn: '2026-11-02',
  archived: false,
}
const hotel: Location = { ...home, id: 'loc-1', name: 'Marriott Downtown', present: ['flat-bench'], dumbbellMaxLb: 25, startedFrom: 'empty', createdOn: '2026-11-10' }
const cabin: Location = { ...home, id: 'loc-2', name: 'Cabin', present: [], dumbbellMaxLb: 0, startedFrom: 'empty', createdOn: '2026-11-08', archived: true }

const session = (status: Workout['status'], locationId?: string): Pick<Workout, 'status' | 'locationId'> => ({ status, ...(locationId ? { locationId } : {}) })

describe('the gym a day’s lift runs at', () => {
  it('a session started (open, or left early and resumable) stays at the gym stamped at Start', () => {
    expect(liftGym(session('in-progress', 'loc-1'), home, [home, hotel]).id).toBe('loc-1')
    expect(liftGym(session('abandoned', 'loc-1'), home, [home, hotel]).id).toBe('loc-1')
  })
  it('an archived gym is still where its session ran', () => {
    expect(liftGym(session('in-progress', 'loc-2'), home, [home, cabin]).id).toBe('loc-2')
  })
  it('a session stamped with no gym (every workout before M4b) ran at Planet Fitness, whatever is active now', () => {
    expect(liftGym(session('in-progress'), hotel, [home, hotel]).id).toBe(PLANET_FITNESS_LOCATION_ID)
  })
  it('a session still to start, or finished, is the active gym’s (Shawn’s Nov 1 answer 9)', () => {
    expect(liftGym(null, hotel, [home, hotel]).id).toBe('loc-1')
    expect(liftGym(session('finished', PLANET_FITNESS_LOCATION_ID), hotel, [home, hotel]).id).toBe('loc-1')
    expect(liftGym(session('planned', PLANET_FITNESS_LOCATION_ID), hotel, [home, hotel]).id).toBe('loc-1')
  })
  it('a stamped gym with no row and no Planet Fitness row falls back to the active gym', () => {
    expect(liftGym(session('in-progress', 'loc-9'), hotel, [hotel]).id).toBe('loc-1')
  })
})

describe('the gym a lift still to start is offered at (Nov 6)', () => {
  const w = (id: string, date: string, status: Workout['status'], locationId?: string, startedAt?: string) => ({ id, date, status, ...(locationId ? { locationId } : {}), ...(startedAt ? { startedAt } : {}) })
  const logged = (...ids: string[]) => new Set(ids)

  it('is the gym the last logged lift ran at, by date, then by start', () => {
    const workouts = [w('a', '2026-11-03', 'finished', 'loc-1'), w('b', '2026-11-05', 'finished'), w('c', '2026-11-04', 'finished', 'loc-1')]
    expect(lastLoggedGym(workouts, logged(), [home, hotel])?.id).toBe(PLANET_FITNESS_LOCATION_ID)
    const sameDay = [w('a', '2026-11-05', 'finished', 'loc-1', '2026-11-05T22:00:00Z'), w('b', '2026-11-05', 'finished', undefined, '2026-11-05T12:00:00Z')]
    expect(lastLoggedGym(sameDay, logged(), [home, hotel])?.id).toBe('loc-1')
  })

  it('counts a session left early or still open only once a set is logged on it', () => {
    const workouts = [w('a', '2026-11-03', 'finished'), w('b', '2026-11-05', 'abandoned', 'loc-1'), w('c', '2026-11-06', 'in-progress', 'loc-1')]
    expect(lastLoggedGym(workouts, logged(), [home, hotel])?.id).toBe(PLANET_FITNESS_LOCATION_ID)
    expect(lastLoggedGym(workouts, logged('b'), [home, hotel])?.id).toBe('loc-1')
  })

  it('is nothing before the first lift, or when the last gym is archived, and the active gym is offered instead', () => {
    expect(lastLoggedGym([], logged(), [home, hotel])).toBeNull()
    expect(lastLoggedGym([w('a', '2026-11-03', 'finished', 'loc-2')], logged(), [home, cabin])).toBeNull()
    expect(gymToOffer(null, hotel).id).toBe('loc-1')
    expect(gymToOffer(home, hotel).id).toBe(PLANET_FITNESS_LOCATION_ID)
  })
})

describe('a hold or back-off morning’s swap call at a gym', () => {
  const swap = { swapSuggested: true }
  it('takes the first swap whose machine is here: the elliptical, then the rower', () => {
    expect(swapCallAt(swap, new Set(['elliptical', 'rower']))).toEqual({ kind: 'take', type: 'elliptical-swap' })
    expect(swapCallAt(swap, new Set(['rower']))).toEqual({ kind: 'take', type: 'rower-swap' })
  })
  it('with neither machine here, suggests nothing: he picks (Shawn’s Nov 1 answer 7)', () => {
    expect(swapCallAt(swap, new Set(['treadmill']))).toEqual({ kind: 'neither' })
  })
  it('no call when the engine suggests no swap, or nothing at all', () => {
    expect(swapCallAt({ swapSuggested: false }, new Set(['elliptical']))).toBeNull()
    expect(swapCallAt(null, new Set(['elliptical']))).toBeNull()
  })
})

describe('the gym a run swap was done at (M4b review)', () => {
  const lift = (date: string, locationId?: string): Pick<Workout, 'date' | 'locationId'> => ({ date, ...(locationId ? { locationId } : {}) })
  const base = { today: '2026-11-10', activeId: PLANET_FITNESS_LOCATION_ID, listed: [home, hotel], picked: null }

  it('a swap logged for today is at the active gym, the one Today names', () => {
    expect(runSwapGym({ ...base, date: '2026-11-10', workouts: [lift('2026-11-10', 'loc-1')] })).toBe(PLANET_FITNESS_LOCATION_ID)
    // A gym picked for another day doesn't follow the form back to today.
    expect(runSwapGym({ ...base, date: '2026-11-10', workouts: [], picked: { date: '2026-11-09', locationId: 'loc-1' } })).toBe(PLANET_FITNESS_LOCATION_ID)
  })
  it('a back-dated swap on a day whose lift ran at another gym is preset to that gym', () => {
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [lift('2026-11-08'), lift('2026-11-09', 'loc-1')] })).toBe('loc-1')
  })
  it('a back-dated swap on a day with no lift is preset to the active gym; a gym picked on the logger wins either way', () => {
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [lift('2026-11-10', 'loc-1')] })).toBe(PLANET_FITNESS_LOCATION_ID)
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [], picked: { date: '2026-11-09', locationId: 'loc-1' } })).toBe('loc-1')
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [lift('2026-11-09', 'loc-1')], picked: { date: '2026-11-09', locationId: PLANET_FITNESS_LOCATION_ID } })).toBe(PLANET_FITNESS_LOCATION_ID)
  })
  it('a gym picked for one earlier day stays with that day: another day the logger moves to gets its own preset', () => {
    // Planet Fitness tapped for Sunday, then the logger moved to Monday, whose lift ran at the hotel.
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [lift('2026-11-09', 'loc-1')], picked: { date: '2026-11-08', locationId: PLANET_FITNESS_LOCATION_ID } })).toBe('loc-1')
    // And back on Sunday, the tap stands.
    expect(runSwapGym({ ...base, date: '2026-11-08', workouts: [lift('2026-11-08', 'loc-1')], picked: { date: '2026-11-08', locationId: PLANET_FITNESS_LOCATION_ID } })).toBe(PLANET_FITNESS_LOCATION_ID)
  })
  it('an edited swap keeps the gym it was stored at, today or earlier, whatever is active now', () => {
    expect(runSwapGym({ ...base, date: '2026-11-10', workouts: [], stored: 'loc-1' })).toBe('loc-1')
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [lift('2026-11-09')], stored: 'loc-1' })).toBe('loc-1')
  })
  it('keeps an archived stored gym', () => {
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [], stored: 'loc-2' })).toBe('loc-2')
  })
  it('a gym picked for that day wins over the stored one', () => {
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [], stored: 'loc-1', picked: { date: '2026-11-09', locationId: PLANET_FITNESS_LOCATION_ID } })).toBe(PLANET_FITNESS_LOCATION_ID)
  })
  it('stored null behaves as before', () => {
    const input = { ...base, date: '2026-11-09', workouts: [lift('2026-11-09', 'loc-1')] }
    expect(runSwapGym({ ...input, stored: null })).toBe(runSwapGym(input))
  })
  it('a pick or a lift at a gym the lists no longer offer (archived) falls back to the active gym', () => {
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [lift('2026-11-09', 'loc-2')] })).toBe(PLANET_FITNESS_LOCATION_ID)
    expect(runSwapGym({ ...base, date: '2026-11-09', workouts: [], picked: { date: '2026-11-09', locationId: 'loc-2' } })).toBe(PLANET_FITNESS_LOCATION_ID)
  })
})

describe('the gym a lift still to start is planned at, once one is picked on Today', () => {
  const lift = (date: string, startedAt?: string, locationId?: string) => ({ id: 'w', date, status: 'finished' as const, ...(startedAt ? { startedAt } : {}), ...(locationId ? { locationId } : {}) })
  const STARTED = '2026-11-03T14:00:00.000Z'
  const atHome = [lift('2026-11-03', STARTED)]
  const pick = (workouts: ReturnType<typeof lift>[], active: Location, change: { locationId: string; at: string } | null, locations: Location[] = [home, hotel, cabin]) =>
    gymForNewLift({ workouts, loggedWorkoutIds: new Set(), locations, active, change }).id

  it('with no pick, stays the last logged lift’s gym', () => {
    expect(pick(atHome, hotel, null)).toBe(home.id)
  })
  it('a pick made after that lift started wins; one made before it does not', () => {
    expect(pick(atHome, hotel, { locationId: 'loc-1', at: '2026-11-05T14:00:00.000Z' })).toBe('loc-1')
    expect(pick(atHome, hotel, { locationId: 'loc-1', at: '2026-11-03T13:00:00.000Z' })).toBe(home.id)
  })
  it('ignores a pick naming a gym that is no longer the active one', () => {
    expect(pick(atHome, hotel, { locationId: 'loc-2', at: '2026-11-05T14:00:00.000Z' })).toBe(home.id)
  })
  it('offers the active gym when nothing is logged', () => {
    expect(pick([], hotel, null)).toBe('loc-1')
  })
  it('reads a lift with no start time from the start of its date', () => {
    const unstamped = [lift('2026-11-03')]
    expect(pick(unstamped, hotel, { locationId: 'loc-1', at: '2026-11-04T09:00:00.000Z' })).toBe('loc-1')
    expect(pick(unstamped, hotel, { locationId: 'loc-1', at: '2026-11-02T09:00:00.000Z' })).toBe(home.id)
  })
  it('never offers an archived gym: the last lift’s, or the active one', () => {
    expect(pick([lift('2026-11-03', STARTED, 'loc-2')], hotel, null)).toBe('loc-1')
    expect(pick(atHome, cabin, { locationId: 'loc-2', at: '2026-11-05T14:00:00.000Z' })).toBe(home.id)
  })
  it('treats a time that does not parse as no pick', () => {
    expect(pick(atHome, hotel, { locationId: 'loc-1', at: 'soon' })).toBe(home.id)
  })
})
