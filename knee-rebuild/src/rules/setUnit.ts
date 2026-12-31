import { effectiveSlot } from './effectiveSlot.ts'
import { EXTRA_PREFIX } from './extensions.ts'
import type { Exercise, RepUnit, SessionTemplate, SetLog, Slot } from '../schema/index.ts'

/*
 * What a stored set was counted in (Batch G's review, PROGRAM-QUESTIONS 242(i), 243(j)). A set
 * stores a number of reps or a number of seconds. Whether "reps" were reps, steps, yards or minutes
 * is the slot's: the lateral band walk is counted in reps where it stands in for the abductor
 * machine and in steps on its own slot, and the farmer's carry is 40 yards, not 40 reps. So an
 * earlier set is worded by the slot it ran on, never by the card or the screen it is shown on.
 *
 * DISPLAY ONLY: nothing reads this but the words of a logged set.
 */

/** program.md's slots by id, across every session of every phase. Ids are unique (the seed's schema test holds them so). */
export function slotsById(templates: readonly SessionTemplate[]): Map<string, Slot> {
  return new Map(templates.flatMap((t) => t.slots.map((s) => [s.id, s] as const)))
}

/**
 * The unit a set's count is in. Seconds when the set stores seconds. Otherwise the unit of the slot
 * it ran on, as that slot counts the exercise that was done (`effectiveSlot`): a program slot by its
 * id, an extra-time slot by the program slot it was borrowed from. A slot that isn't program.md's
 * (an exercise Shawn added, an accessory taken for extra time) counts reps or seconds only
 * (`notAddableReason` keeps yards, minutes and steps where program.md puts them), so it is reps.
 */
export function setUnit(set: Pick<SetLog, 'slotId' | 'seconds'>, exercise: Exercise | null, slots: ReadonlyMap<string, Slot>): RepUnit {
  if (set.seconds !== undefined) return 'seconds'
  const written = slots.get(set.slotId) ?? (set.slotId.startsWith(EXTRA_PREFIX) ? slots.get(set.slotId.slice(EXTRA_PREFIX.length)) : undefined)
  if (!written) return 'reps'
  const unit = exercise ? effectiveSlot(written, exercise).repUnit : written.repUnit
  // A set with reps on a slot that counts seconds was logged before the slot's unit applied to it: it is what it stores.
  return unit === 'seconds' ? 'reps' : unit
}
