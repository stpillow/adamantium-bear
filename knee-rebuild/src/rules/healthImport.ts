import type { IsoDate, Run, RunType, SessionLetter, SessionTemplate } from '../schema/index.ts'
import { addDays, todayIn } from './calendar.ts'
import { retroDates } from './retro.ts'
import { hrFromStrava, type RunDraft } from './stravaImport.ts'

/*
 * What a workout from Apple Health becomes in the iPhone app (Dec 25; PROGRAM-QUESTIONS 293 to 296).
 * The Strava import's terms (142): nothing is saved on its own. A run, elliptical or rowing workout
 * opens the run logger filled in, and Save waits on max pain and effort, which Health never has; a
 * strength workout points at that day's preview; anything else is only counted. Like the Strava
 * import it writes a draft and reads no heart-rate setting; the runs it is handed are only matched
 * by day, kind, time and distance.
 */

/** The fields of a Health workout this reads, as the Health plugin hands them over. */
export interface HealthWorkout {
  /** HealthKit's own id for the workout. */
  platformId?: string
  workoutType: string
  /** Seconds, pauses left out. */
  duration: number
  /** Meters; absent when Health has none. */
  totalDistance?: number
  /** Instants, ISO 8601. */
  startDate: string
  endDate: string
  /** The app or watch that recorded it. */
  sourceName?: string
}

const METERS_PER_MILE = 1609.344
/** Two records of one run differ a little (the watch pauses, Strava trims): within these they are the same run. */
const SAME_MINUTES = 1
const SAME_MILES = 0.05

const RUNS = new Set(['running', 'runningTreadmill'])
const SWAPS: Readonly<Record<string, RunType>> = { elliptical: 'elliptical-swap', rowing: 'rower-swap', rowingMachine: 'rower-swap' }
const LIFTS = new Set(['strengthTraining', 'traditionalStrengthTraining', 'functionalStrengthTraining'])

/** Whether a day's preview can log a lift: yes; no lift is scheduled; or the one that is isn't the current phase's. */
export type LiftStanding = 'loggable' | 'unplanned' | 'other-phase'

/** `lateLift`'s terms (141) for a past day, asked before he is sent there; today's lift needs only its template. */
export function liftStanding(input: {
  date: IsoDate
  today: IsoDate
  startDate: IsoDate
  currentPhase: number
  phaseEnteredWeek: number
  /** The lift the schedule (with its moves) puts on `date`, or null. */
  letter: SessionLetter | null
  templates: readonly Pick<SessionTemplate, 'phase' | 'letter'>[]
}): LiftStanding {
  const { date, today, startDate, currentPhase, phaseEnteredWeek, letter, templates } = input
  if (letter === null) return 'unplanned'
  if (!templates.some((t) => t.phase === currentPhase && t.letter === letter)) return 'other-phase'
  return date === today || retroDates(today, startDate, phaseEnteredWeek).includes(date) ? 'loggable' : 'other-phase'
}

export type HealthOffer =
  | {
      kind: 'run'
      id: string
      draft: RunDraft
      /** When it ran, for asking Health its heart rate. */
      from: string
      to: string
      source: string | null
      /** The type is a default, for him to check: no run was planned that day. */
      typeGuessed: boolean
      /** A run came with no distance: the draft holds 0 miles, never the planned ones, and he sets them. */
      noDistance: boolean
      /** A run like it is already logged that day. Offered all the same: the match can be wrong. */
      alreadyLogged: boolean
    }
  | {
      kind: 'lift'
      id: string
      date: IsoDate
      source: string | null
      standing: LiftStanding
    }

export interface HealthContext {
  /** The user's time zone: a workout belongs to the day it started there. */
  timeZone: string
  /** The days a run can be logged for (the run logger's `dateChoices`). */
  dates: readonly IsoDate[]
  /** The run the schedule puts on a day, or null. */
  scheduledRun: (date: IsoDate) => RunType | null
  liftOn: (date: IsoDate) => LiftStanding
  runs: readonly Pick<Run, 'date' | 'type' | 'miles' | 'minutes'>[]
  /** Days with a lift already logged or started: a strength workout then is that session. */
  liftDays: ReadonlySet<IsoDate>
}

const isSwap = (type: RunType): boolean => type === 'elliptical-swap' || type === 'rower-swap'

/** Whether a logged run reads as the same outing: the same day and kind, and about the same time or distance. */
export function sameOuting(draft: Pick<RunDraft, 'date' | 'type' | 'miles' | 'minutes'>, run: Pick<Run, 'date' | 'type' | 'miles' | 'minutes'>): boolean {
  if (draft.date !== run.date) return false
  if (isSwap(draft.type) || isSwap(run.type) ? draft.type !== run.type : false) return false
  if (Math.abs(draft.minutes - run.minutes) <= SAME_MINUTES) return true
  return draft.miles > 0 && Math.abs(draft.miles - run.miles) <= SAME_MILES
}

/** The workouts to offer, newest first, and how many others on those days the program doesn't log. */
export function healthOffers(workouts: readonly HealthWorkout[], ctx: HealthContext): { offers: HealthOffer[]; leftOut: number } {
  const offers: HealthOffer[] = []
  let leftOut = 0
  for (const w of [...workouts].sort((a, b) => Date.parse(b.startDate) - Date.parse(a.startDate))) {
    const start = new Date(w.startDate)
    if (Number.isNaN(start.getTime())) continue
    const date = todayIn(start, ctx.timeZone)
    if (!ctx.dates.includes(date)) continue
    const id = w.platformId ?? w.startDate
    const source = w.sourceName?.trim() || null
    if (LIFTS.has(w.workoutType)) {
      if (!ctx.liftDays.has(date)) offers.push({ kind: 'lift', id, date, source, standing: ctx.liftOn(date) })
      continue
    }
    const swap = SWAPS[w.workoutType] ?? null
    if (swap === null && !RUNS.has(w.workoutType)) {
      leftOut += 1
      continue
    }
    const scheduled = ctx.scheduledRun(date)
    const meters = w.totalDistance ?? 0
    const draft: RunDraft = {
      date,
      type: swap ?? scheduled ?? 'easy',
      miles: swap === null && Number.isFinite(meters) && meters > 0 ? Math.round((meters / METERS_PER_MILE) * 100) / 100 : 0,
      minutes: Number.isFinite(w.duration) && w.duration > 0 ? Math.round(w.duration) / 60 : 0,
      rpe: null,
      avgHr: null,
      maxHr: null,
      stravaUrl: '',
      notes: '',
    }
    offers.push({
      kind: 'run',
      id,
      draft,
      from: w.startDate,
      to: w.endDate,
      source,
      typeGuessed: swap === null && scheduled === null,
      noDistance: swap === null && draft.miles === 0,
      alreadyLogged: ctx.runs.some((r) => sameOuting(draft, r)),
    })
  }
  return { offers, leftOut }
}

/** The draft with the heart rate Health gave for its time, under the Strava import's rules (152): rounded, a misread dropped, never clamped. */
export function withHeartRate(draft: RunDraft, heart: { average?: number; max?: number } | null): RunDraft {
  return { ...draft, ...hrFromStrava(heart?.average, heart?.max) }
}

/** The span to ask Health for: from a day before the first day that can be logged (any time zone's midnight is inside it) to now. */
export function healthSpan(dates: readonly IsoDate[], now: Date): { startDate: string; endDate: string } | null {
  const first = dates[0]
  return first ? { startDate: `${addDays(first, -1)}T00:00:00.000Z`, endDate: now.toISOString() } : null
}
