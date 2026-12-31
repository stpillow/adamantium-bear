import { exerciseById } from '../../program/program.ts'
import { effectiveSlot } from '../../rules/effectiveSlot.ts'
import type { EngineMode } from '../../rules/engineMode.ts'
import { painRewriteAllowed, type Draft } from '../../rules/prefill.ts'
import type { RepUnit, SessionTemplate, SetLog, Side, Slot, StopReason } from '../../schema/index.ts'
import { loggedMaxPain, setWords, sideWords } from '../SessionRunner.helpers.ts'
import { exerciseBlocks } from './Summary.helpers.ts'

/*
 * Correcting a set of a finished or ended session. The session is never reopened: an open session is
 * read by no rule, so a forgotten re-finish would silently drop its back-off. Only the sets (and the
 * max pain that follows them) change.
 */

export interface CorrectionRow {
  set: SetLog
  slot: Slot | null
  repUnit: RepUnit
  words: string
}

export interface CorrectionGroup {
  key: string
  label: string
  name: string
  rows: CorrectionRow[]
}

export const CORRECT_LABEL = 'Correct a logged set'
export const CORRECT_INTRO = 'Tap the set that is wrong. The session stays as it is.'
export const ONLY_SET_WORDS = 'This is the only set logged, so it can’t be removed: a session needs one.'

export function correctionSavedWords(mode: EngineMode): string {
  return mode === 'tester' ? 'Saved.' : 'Saved. The readings above and the next session follow the corrected log.'
}

export function sharedPainWords(n: number): string {
  return `Rated once for this exercise, so a change goes on all ${n} of its sets.`
}

/** What lifting a stop does, by the count the set would keep. */
export function liftWords(count: number): string {
  return count === 0 ? 'Not a stop: remove this set' : 'Not a stop: keep this set'
}

/** Every logged set, grouped as the Summary names them, then any whose slot is no longer on the session. */
export function correctionGroups(template: SessionTemplate, sets: readonly SetLog[], injuredSide: Side): CorrectionGroup[] {
  const onTemplate = new Set(template.slots.map((s) => s.id))
  const off = sets.filter((s) => !onTemplate.has(s.slotId))
  const blocks = [
    ...exerciseBlocks(template, sets),
    ...Array.from(new Set(off.map((s) => s.exerciseId))).map((exerciseId) => ({ exerciseId, label: '', sets: off.filter((s) => s.exerciseId === exerciseId) })),
  ]
  const order = (s: SetLog) => (s.side === 'both' || s.side === injuredSide ? 0 : 1)
  return blocks.map((block) => {
    const exercise = exerciseById(block.exerciseId)
    return {
      key: `${block.label}-${block.exerciseId}`,
      label: block.label,
      name: exercise.name,
      rows: [...block.sets]
        .sort((a, b) => a.setNumber - b.setNumber || order(a) - order(b))
        .map((set) => {
          const planned = template.slots.find((s) => s.id === set.slotId)
          const slot = planned ?? null
          const repUnit: RepUnit = planned ? effectiveSlot(planned, exercise).repUnit : set.seconds !== undefined ? 'seconds' : 'reps'
          const side = sideWords(set.side, injuredSide)
          return { set, slot, repUnit, words: `Set ${set.setNumber}${side ? ` · ${side}` : ''} · ${setWords(set, repUnit, exercise)}` }
        }),
    }
  })
}

/** The stored set with the draft's values; its id, time stamp, rack cap, side, range and stage are kept. */
export function correctedSet(original: SetLog, draft: Draft, stop: StopReason | null): SetLog {
  const { rpe: _rpe, painDuring: _pain, stopped: _stopped, stopReason: _reason, ...kept } = original
  void [_rpe, _pain, _stopped, _reason]
  const count = Math.max(0, Math.round(draft.count))
  return {
    ...kept,
    load: Math.max(0, draft.load),
    ...(original.seconds !== undefined ? { seconds: count } : { reps: count }),
    ...(draft.rpe !== null ? { rpe: draft.rpe } : {}),
    ...(draft.pain !== null ? { painDuring: draft.pain } : {}),
    ...(draft.heightIn !== undefined ? { heightIn: draft.heightIn } : {}),
    ...(stop !== null ? { stopped: true, stopReason: stop } : { stopped: false }),
  }
}

/** What one correction writes: the set (or its removal), and the exercise's other sets when pain is rated once for it. */
export function correctionChange(input: { original: SetLog; sets: readonly SetLog[]; draft: Draft; stop: StopReason | null; painPerSet: boolean }): { put: SetLog[]; remove: string[] } {
  const { original, sets, draft, stop, painPerSet } = input
  // Nothing was done and it was not a stop: there is no set.
  if (original.stopped && stop === null && draft.count === 0) return { put: [], remove: [original.id] }
  const put = [correctedSet(original, draft, stop)]
  const own = sets.filter((s) => s.slotId === original.slotId && s.exerciseId === original.exerciseId)
  if (!painPerSet && draft.pain !== null && draft.pain !== original.painDuring && painRewriteAllowed(own)) {
    const pain = draft.pain
    put.push(...own.filter((s) => s.id !== original.id).map((s) => ({ ...s, painDuring: pain })))
  }
  return { put, remove: [] }
}

/** The workout's max pain after a correction: it follows the log, but a higher number typed at Finish is kept. */
export function maxPainAfter(stored: number | undefined, before: readonly SetLog[], after: readonly SetLog[]): number | undefined {
  const now = loggedMaxPain(after)
  if (stored === undefined || now === null) return stored
  return stored === loggedMaxPain(before) ? now : Math.max(stored, now)
}
