import type { IsoDate, Location, Workout } from '../schema/index.ts'
import { suggestedRunSwap, type Available, type RunSwapType } from './equipment.ts'
import { locationIdOf, locationOrHome } from './locations.ts'

/*
 * Where the day's training happens (M4b, design sections 5 and 7): the gym the day's lift runs at,
 * and what a hold or back-off morning's swap call comes to at a gym. Today and the run logger ask
 * these; nothing on screen decides either.
 */

/**
 * The gym the day's lift runs at: a session already started (open, or left early and resumable)
 * stays at the gym stamped at Start (`locationIdOf`: none means Planet Fitness), archived or not;
 * one still to start, or finished, is the active gym's (Shawn's Nov 1 answer 9: an away gym stays
 * active until he changes it). The runner plans at the same stamped gym.
 */
export function liftGym(workout: Pick<Workout, 'status' | 'locationId'> | null, active: Location, locations: readonly Location[]): Location {
  if (workout && (workout.status === 'in-progress' || workout.status === 'abandoned')) return locationOrHome(locations, locationIdOf(workout)) ?? active
  return active
}

type OfferedWorkout = Pick<Workout, 'id' | 'date' | 'status' | 'startedAt' | 'locationId'>

/** The most recent workout with a set logged or a finish on it, by date, then by start; null with none. */
function lastLoggedLift(workouts: readonly OfferedWorkout[], loggedWorkoutIds: ReadonlySet<string>): OfferedWorkout | null {
  const logged = workouts.filter((w) => w.status === 'finished' || loggedWorkoutIds.has(w.id))
  return [...logged].sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt ?? '').localeCompare(a.startedAt ?? ''))[0] ?? null
}

/**
 * The gym the last logged lift ran at (Shawn's Nov 6 ask): the most recent workout with a set logged
 * or a finish on it, by date, then by start, its stamped gym (none means Planet Fitness). Null when
 * nothing is logged yet, or when that gym is archived and no list offers it: the caller then falls
 * back to the active gym.
 */
export function lastLoggedGym(
  workouts: readonly Pick<Workout, 'id' | 'date' | 'status' | 'startedAt' | 'locationId'>[],
  loggedWorkoutIds: ReadonlySet<string>,
  locations: readonly Location[],
): Location | null {
  const last = lastLoggedLift(workouts, loggedWorkoutIds)
  if (!last) return null
  const gym = locations.find((l) => l.id === locationIdOf(last))
  return gym && !gym.archived ? gym : null
}

/**
 * Where a lift still to start is offered first (Nov 6): the gym the last logged lift ran at, else the
 * active gym. Shawn can pick another on Today before Start; a session already started stays where it
 * was stamped (`liftGym`).
 */
export function gymToOffer(lastLogged: Location | null, active: Location): Location {
  return lastLogged ?? active
}

/**
 * The gym a lift still to start is planned at: the one offered (`gymToOffer`), unless Shawn picked
 * the active gym after the last logged lift started, in which case that pick wins (sharpens
 * PROGRAM-QUESTIONS 139). A pick naming another gym than the active one, an archived gym, or with a
 * time that does not parse is stale and ignored. A lift with no start time counts from the start of
 * its date.
 */
export function gymForNewLift(input: {
  workouts: readonly OfferedWorkout[]
  loggedWorkoutIds: ReadonlySet<string>
  locations: readonly Location[]
  active: Location
  change: { locationId: string; at: string } | null
}): Location {
  const { workouts, loggedWorkoutIds, locations, active, change } = input
  if (change && change.locationId === active.id && !active.archived) {
    const at = Date.parse(change.at)
    const last = lastLoggedLift(workouts, loggedWorkoutIds)
    if (!Number.isNaN(at) && (!last || at > Date.parse(last.startedAt ?? `${last.date}T00:00:00.000Z`))) return active
  }
  return gymToOffer(lastLoggedGym(workouts, loggedWorkoutIds, locations), active)
}

export type SwapCall = { kind: 'take'; type: RunSwapType } | { kind: 'neither' }

/**
 * What a hold or back-off morning's swap call comes to at a gym: `take` the first swap whose machine
 * is here, elliptical then rower (`suggestedRunSwap`), or `neither`, when nothing is suggested and
 * he picks (Shawn's Nov 1 answer 7). Null when the engine calls for no swap.
 */
export function swapCallAt(suggestion: { swapSuggested: boolean } | null, available: Available): SwapCall | null {
  if (!suggestion?.swapSuggested) return null
  const type = suggestedRunSwap(available)
  return type ? { kind: 'take', type } : { kind: 'neither' }
}

/**
 * The gym a run swap (elliptical or rower) logged for `date` was done at, by id (M4b review). One
 * logged for today is at the active gym, the one Today names. One logged for an earlier day is at
 * the gym picked on the logger for that day, else the gym that day's lift was stamped with, else the
 * active gym: a preset he can change, since the app keeps no record of which gym was active that
 * day. A pick belongs to the day it was made for, so moving the logger to another day gives that
 * day its own preset. A pick or a lift at a gym the lists no longer offer (`listed`) falls back to
 * the active gym. A swap being edited keeps the gym it was stored at (`stored`), today or earlier and
 * archived or not, unless one is picked for its day.
 */
export function runSwapGym(input: {
  date: IsoDate
  today: IsoDate
  activeId: string
  /** The gyms the lists offer (`listedLocations`). */
  listed: readonly Pick<Location, 'id'>[]
  workouts: readonly Pick<Workout, 'date' | 'locationId'>[]
  /** A gym picked on the logger, with the day it was picked for, or null. */
  picked: { date: IsoDate; locationId: string } | null
  /** The gym already stored on the swap being edited, or null or absent for a new run. */
  stored?: string | null
}): string {
  const offered = (id: string | null | undefined): id is string => id != null && input.listed.some((l) => l.id === id)
  const picked = input.picked?.date === input.date ? input.picked.locationId : null
  if (input.stored != null) return offered(picked) ? picked : input.stored
  if (input.date === input.today) return input.activeId
  if (offered(picked)) return picked
  const lift = input.workouts.find((w) => w.date === input.date)
  const liftId = lift ? locationIdOf(lift) : null
  return offered(liftId) ? liftId : input.activeId
}
