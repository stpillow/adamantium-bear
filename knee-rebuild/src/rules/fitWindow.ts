import type { Exercise, RepUnit } from '../schema/index.ts'
import { EXTENSION_MAX } from './extensions.ts'

/*
 * "I have 40 minutes": how much of a session fits the time he has. The minutes are door to door
 * (Shawn, Nov 8, decision 14: "45 minutes means door-to-door"): the warm-up's minutes (the bike and
 * the knee circuit, src/rules/warmUp.ts) come off the top before any exercise is fitted, both when
 * the session is cut and when extra time is filled, and every minutes figure here includes them
 * (PROGRAM-QUESTIONS 166). Shawn gives the minutes; this
 * estimates what each exercise takes (its sets, the work in each, the rest after it, and the warm-up
 * sets shown before set 1 of a big lift, each followed by a full rest: PROGRAM-QUESTIONS 167) and drops whole
 * exercises, never trims a set, until the rest fits.
 *
 * What goes first, in three tiers: the exercises he added, then the ones program.md marks optional,
 * then program.md's own. Inside each tier the upper-body exercises go first, from the last one
 * backwards, and then the rest, from the end of the session backwards (Shawn, Nov 17: "it should
 * cut upper body before knee"; PROGRAM-QUESTIONS 274). Upper body is the exercise the slot runs
 * today being a push or a pull (`isUpperBody`); core, carries and everything else count with the
 * knee work. The tiers stay above that split, so an optional knee exercise still goes before a
 * required upper-body one. A superset goes or stays as one, and counts as upper body only when
 * every member is. An exercise already logged, and the session's first, are never dropped. An extra
 * already logged stays too, and its minutes are counted before anything is cut, so what is kept
 * fits while there is still something to drop (PROGRAM-QUESTIONS 273).
 *
 * Then the put-back (PROGRAM-QUESTIONS 276). The cut takes whole exercises, and a superset as one,
 * so the last one it takes can leave minutes spare. What was cut is offered those minutes in the
 * reverse of the order it went, the last cut first, and goes back in when it fits: program.md's own
 * knee work is offered them before its upper body, and its upper body before the optional ones and
 * his own adds, whatever those train. So inside a tier an upper-body exercise runs only in minutes
 * no knee exercise left out could have used; across the tiers the tier decides, in the put-back as
 * in the cut: a press of program.md's own can go back while a knee exercise he added, which would
 * have fitted in its place, stays out (PROGRAM-QUESTIONS 276d).
 *
 * With more time than the session takes, it goes the other way: exercises from the pool in
 * src/rules/extensions.ts are added, in order, while the next one still fits (never more than
 * EXTENSION_MAX, and only ones the gym can run); the upper-body split plays no part in that. The
 * estimate is a plain one (4 s a rep, 20 s to set up and log a set, the Settings rest after each);
 * it is a guide to what fits, not a promise.
 */

export const WINDOW_MIN = 15
export const WINDOW_MAX = 120
export const WINDOW_STEP = 5
/** Where the time stepper starts. */
export const WINDOW_DEFAULT = 45

const REP_SECONDS = 4
const SET_SECONDS = 20

/** One side of a slot as the plan prescribes it. */
export interface WindowSide {
  sets: number
  repsTarget: number
  repUnit: RepUnit
}

/** What the fit needs to know of a slot, in session order. */
export interface WindowSlot {
  slotId: string
  groupId?: string
  /** Shawn added it (`isAddedSlotId`). */
  added: boolean
  /** program.md marks it optional. */
  optional: boolean
  /** A set of it is already logged this session. */
  logged: boolean
  /** The exercise it runs today is upper-body work (`isUpperBody`): cut before the knee work. */
  upper: boolean
  /** One per side, injured side first. */
  sides: readonly WindowSide[]
  /** Part of the pool for extra time, not the session: it runs only if added for the minutes. */
  extra?: boolean
  /** An extra the gym can run as it stands; one it can't is never added. Absent means it can. */
  eligible?: boolean
  /** The reps of each warm-up set shown before set 1 (`rampReps`, src/rules/warmUpRamp.ts); absent or [] = none. Counted, never logged. */
  rampReps?: readonly number[]
}

/**
 * Upper-body work, for the cut: a push or a pull. Core, carries and every other pattern count with
 * the knee work (PROGRAM-QUESTIONS 274). Asked of the exercise a slot runs in the plan the fit is
 * handed (the gym's substitution, a rack move, an edited list), never of the template's default.
 * The app hands it the plan before this session's swaps, so a swap in the runner never moves the
 * cut (PROGRAM-QUESTIONS 275).
 */
export function isUpperBody(exercise: Pick<Exercise, 'pattern'>): boolean {
  return exercise.pattern === 'push' || exercise.pattern === 'pull'
}

/** The minutes as stored: whole minutes in range, or null for the full session. */
export function cleanWindow(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const n = Math.round(value)
  return n >= WINDOW_MIN && n <= WINDOW_MAX ? n : null
}

/** The seconds of work in one set of a side, setting up and logging included. Training load's estimate of a late session's minutes reads it too. */
export function setWorkSeconds(side: Pick<WindowSide, 'repsTarget' | 'repUnit'>): number {
  const count = side.repsTarget
  switch (side.repUnit) {
    case 'seconds':
      return count + SET_SECONDS
    case 'minutes':
      return count * 60 + SET_SECONDS
    case 'yards':
    case 'steps':
      return count * 2 + SET_SECONDS
    case 'reps':
      return count * REP_SECONDS + SET_SECONDS
  }
}

/** A slot's work in seconds, and its rounds (the sets across its sides, each followed by a rest); a warm-up set is a round of its own. */
function slotWork(slot: WindowSlot): { work: number; rounds: number } {
  let work = 0
  let rounds = 0
  for (const reps of slot.rampReps ?? []) {
    work += setWorkSeconds({ repsTarget: reps, repUnit: 'reps' })
    rounds += 1
  }
  for (const side of slot.sides) {
    work += side.sets * setWorkSeconds(side)
    rounds += side.sets
  }
  return { work, rounds }
}

interface Unit {
  slots: WindowSlot[]
  seconds: number
  /** Position of the first slot in session order. */
  index: number
}

/** A superset's members share their rests: all the work, and one rest per round of the longest member. */
function units(slots: readonly WindowSlot[], restSeconds: number): Unit[] {
  const out: Unit[] = []
  const byGroup = new Map<string, Unit>()
  slots.forEach((slot, index) => {
    const existing = slot.groupId ? byGroup.get(slot.groupId) : undefined
    if (existing) {
      existing.slots.push(slot)
      return
    }
    const unit: Unit = { slots: [slot], seconds: 0, index }
    out.push(unit)
    if (slot.groupId) byGroup.set(slot.groupId, unit)
  })
  for (const unit of out) {
    const parts = unit.slots.map(slotWork)
    unit.seconds = parts.reduce((sum, p) => sum + p.work, 0) + Math.max(0, ...parts.map((p) => p.rounds)) * restSeconds
  }
  return out
}

/** Whole minutes, rounded up, so "40 minutes" never means 41. */
export function minutesOf(seconds: number): number {
  return Math.ceil(seconds / 60)
}

export interface Fit {
  /** The slots that run, in session order. */
  keep: string[]
  /** The extras added for the minutes, in the order they were taken. */
  added: string[]
  /** The slots left out, in the order they were dropped; one put back after the cut is not among them. */
  dropped: string[]
  /** The estimate for the full session and for what is kept, in minutes, door to door: the warm-up included. */
  fullMinutes: number
  keptMinutes: number
  /** What is kept fits the minutes given. False only when the session's first exercise, or what is logged, is already past it. */
  fits: boolean
  /** The warm-up's minutes taken off the top. */
  warmUpMinutes: number
  /** The warm-up alone takes all the minutes given, or more. */
  warmUpPastWindow: boolean
  /** With a warm-up, what it leaves is shorter than the session's first exercise: only that one (and anything logged) stays. */
  firstPastWindow: boolean
  /** Kept slots whose warm-up sets are counted in the time, in session order. */
  ramped: string[]
}

/**
 * Which slots fit `minutes` (null: the full session) once the warm-up's minutes are taken off the
 * top: some left out, or, with time to spare, extras added. A window no longer than the warm-up
 * leaves nothing for the exercises: the first exercise still stays, and `fits` says it runs past.
 */
export function fitToWindow(slots: readonly WindowSlot[], minutes: number | null, restSeconds: number, warmUpMinutes: number): Fit {
  const warm = Math.max(0, warmUpMinutes)
  const base = slots.filter((s) => !s.extra)
  const pool = slots.filter((s) => s.extra)
  const all = units(base, restSeconds)
  const full = all.reduce((sum, u) => sum + u.seconds, 0)
  // The time the exercises have: the cut and the add both read it.
  const limit = minutes === null ? Infinity : Math.max(0, (minutes - warm) * 60)
  // The tier first (his own adds, the optional ones, program.md's own); inside a tier upper body before the rest; inside each, from the end backwards.
  const tier = (u: Unit) => (u.slots.every((s) => s.added) ? 0 : u.slots.every((s) => s.added || s.optional) ? 1 : 2)
  const split = (u: Unit) => (u.slots.every((s) => s.upper) ? 0 : 1)
  const dropOrder = all.filter((u) => u.index !== 0 && !u.slots.some((s) => s.logged)).sort((a, b) => tier(a) - tier(b) || split(a) - split(b) || b.index - a.index)
  // An extra already logged stays, as any logged exercise does, and its minutes are spent: the cut counts them before it drops anything (PROGRAM-QUESTIONS 273).
  const loggedExtras = pool.filter((s) => s.logged)
  const extraSeconds = (slot: WindowSlot) => {
    const { work, rounds } = slotWork(slot)
    return work + rounds * restSeconds
  }
  let total = full + loggedExtras.reduce((sum, slot) => sum + extraSeconds(slot), 0)
  const gone = new Set<Unit>()
  for (const unit of dropOrder) {
    if (total <= limit) break
    gone.add(unit)
    total -= unit.seconds
  }
  // The put-back (PROGRAM-QUESTIONS 276): whole exercises go, so the last one cut can leave minutes spare. What was cut goes back in while it still fits, the last cut first: knee work before upper body, his own adds last.
  for (const unit of [...gone].reverse()) {
    if (total + unit.seconds > limit) continue
    gone.delete(unit)
    total += unit.seconds
  }
  const dropped = [...gone].sort((a, b) => dropOrder.indexOf(a) - dropOrder.indexOf(b)).flatMap((u) => u.slots.map((s) => s.slotId))

  // With the session whole and time left, the pool is taken from the front, after the extras already logged.
  const added: string[] = loggedExtras.map((s) => s.slotId)
  if (minutes !== null && dropped.length === 0) {
    for (const slot of pool) {
      if (added.length >= EXTENSION_MAX) break
      if (slot.logged || slot.eligible === false) continue
      const seconds = extraSeconds(slot)
      if (total + seconds > limit) continue
      added.push(slot.slotId)
      total += seconds
    }
  }
  const out = new Set(dropped)
  const addedIds = new Set(added)
  const kept = slots.filter((s) => (s.extra ? addedIds.has(s.slotId) : !out.has(s.slotId)))
  const first = all[0]
  return {
    keep: kept.map((s) => s.slotId),
    added: slots.filter((s) => addedIds.has(s.slotId)).map((s) => s.slotId),
    dropped,
    fullMinutes: minutesOf(full) + warm,
    keptMinutes: minutesOf(total) + warm,
    fits: total <= limit,
    warmUpMinutes: warm,
    warmUpPastWindow: minutes !== null && minutes <= warm,
    firstPastWindow: minutes !== null && warm > 0 && first !== undefined && first.seconds > limit,
    ramped: kept.filter((s) => (s.rampReps?.length ?? 0) > 0).map((s) => s.slotId),
  }
}
