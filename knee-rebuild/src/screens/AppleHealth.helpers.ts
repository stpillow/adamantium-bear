import type { HealthOffer, LiftStanding } from '../rules/healthImport.ts'
import { milesWords, timeWords } from './RunLogger.helpers.ts'
import { runLabel, shortDateWords } from './Today.helpers.ts'

/** Where iOS keeps the switches. It never tells an app that a read was refused, so an empty list always says this. */
export const PERMISSION_HINT = 'iOS doesn’t tell this app when it isn’t allowed to read something. If a workout is missing, check iPhone Settings, Privacy & Security, Health, Knee.'

const LIFT_WORDS: Readonly<Record<LiftStanding, string>> = {
  loggable: 'Log it from that day’s preview, with its sets.',
  unplanned: 'No lift was planned that day, so it can’t be logged here.',
  'other-phase': 'That day’s lift isn’t part of the current phase, so it can’t be logged now.',
}

/** One line for a workout: its day and where it came from, and what it would log as. */
export function offerWords(offer: HealthOffer): { title: string; detail: string } {
  const from = offer.source ?? 'Apple Health'
  if (offer.kind === 'lift') return { title: `${shortDateWords(offer.date)} · Strength`, detail: `${from}. ${LIFT_WORDS[offer.standing]}` }
  const { type, miles, minutes, date } = offer.draft
  const what = [runLabel(type), miles > 0 ? milesWords(miles) : null, timeWords(minutes)].filter((w) => w !== null).join(', ')
  return {
    title: `${shortDateWords(date)} · ${what}`,
    detail: [
      `${from}.`,
      offer.alreadyLogged ? 'Looks already logged: a run like it is on that day.' : 'Max pain and effort to rate before it saves.',
      offer.noDistance ? 'No distance came with it: set the miles.' : null,
      offer.typeGuessed ? 'Check the run type: it is a guess.' : null,
    ].filter((w) => w !== null).join(' '),
  }
}

/** What the list says about itself: nothing found, or the workouts the program doesn't log. */
export function listWords(count: number, leftOut: number, days: number): string | null {
  const others = leftOut === 0 ? null : `${leftOut} other ${leftOut === 1 ? 'workout' : 'workouts'} left out: not a run, swap or lift.`
  if (count > 0) return others
  return [`Nothing to log from the last ${days} days.`, others].filter((w) => w !== null).join(' ')
}
