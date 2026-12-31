import { addDays } from '../rules/calendar.ts'
import { RETRO_DAYS } from '../rules/retro.ts'
import type { IsoDate } from '../schema/index.ts'
import { cleanCheckDraft, sameForm, type CheckForm } from './MorningCheck.helpers.ts'

/*
 * An unsaved morning check, kept so a stray tab tap or a reload loses nothing typed: localStorage,
 * keyed by the morning it describes, the KOOS draft's way (PROGRAM-QUESTIONS 158). A draft is read by
 * the Morning check screen alone, never by a rule, and is not a saved check, so a missing check still
 * reads hold.
 */

/** Must extend src/db/repo.ts's SWAP_KEY_PREFIX ('knee-rebuild:swaps:'), which forgetSwaps clears; a test pins the two together. */
export const MORNING_DRAFT_PREFIX = 'knee-rebuild:swaps:morning-draft:'

/** The slice of Storage the draft touches, so tests hand in a plain fake. */
type DraftStore = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>

/** That morning's draft, or null; a failed read is no draft, never an error. */
export function readCheckDraft(store: DraftStore, morning: IsoDate): CheckForm | null {
  try {
    const raw = store.getItem(`${MORNING_DRAFT_PREFIX}${morning}`)
    return raw === null ? null : cleanCheckDraft(JSON.parse(raw))
  } catch {
    return null
  }
}

/** Writes the draft on every change; a form back to how it opened removes it. */
export function writeCheckDraft(store: DraftStore, morning: IsoDate, form: CheckForm, opening: CheckForm): void {
  try {
    const key = `${MORNING_DRAFT_PREFIX}${morning}`
    if (sameForm(form, opening)) store.removeItem(key)
    else store.setItem(key, JSON.stringify(form))
  } catch {
    // Private browsing: the form still works, it just won't survive a reload.
  }
}

/** Takes one morning's draft out, after a save. */
export function clearCheckDraft(store: DraftStore, morning: IsoDate): void {
  try {
    store.removeItem(`${MORNING_DRAFT_PREFIX}${morning}`)
  } catch {
    // Private browsing: nothing was stored.
  }
}

/** Drops drafts for mornings before the window a late check can still use (and any with no readable date). */
export function dropOldCheckDrafts(store: DraftStore, today: IsoDate): void {
  try {
    const oldest = addDays(today, -RETRO_DAYS)
    const stale: string[] = []
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)
      if (!key?.startsWith(MORNING_DRAFT_PREFIX)) continue
      const morning = key.slice(MORNING_DRAFT_PREFIX.length)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(morning) || morning < oldest) stale.push(key)
    }
    for (const key of stale) store.removeItem(key)
  } catch {
    // Private browsing: nothing was stored.
  }
}
