import { z } from 'zod'
import { addDays } from '../rules/calendar.ts'
import type { RunDraft } from '../rules/stravaImport.ts'
import { IsoDate, RunType, type Run } from '../schema/index.ts'
import type { DraftStore } from './Koos.helpers.ts'
import { formFromDraft, openForm, type RunEntry } from './RunLogger.helpers.ts'
import { shortDateWords } from './Today.helpers.ts'

/*
 * The run logger's kept draft (the KOOS draft's pattern, PROGRAM-QUESTIONS 158): localStorage,
 * written on every change, cleared on Save, so a tab tap or a reload loses nothing. No rule reads
 * it, and nothing is a run until Save.
 */

/** Must extend src/db/repo.ts's SWAP_KEY_PREFIX ('knee-rebuild:swaps:'), which forgetSwaps clears on Reset and import; a test pins it. */
export const RUN_DRAFT_KEY = 'knee-rebuild:swaps:run-draft'

const scale = (min: number) => z.number().int().min(min).max(10).nullable()

/** The stored shape. Typed text the form refuses in words (a heart rate, a link) is kept as typed. */
const Stored = z.strictObject({
  keptOn: IsoDate,
  editing: z.string().nullable(),
  form: z.strictObject({
    date: IsoDate,
    type: RunType.nullable(),
    miles: z.number().nonnegative().nullable(),
    minutes: z.number().nonnegative(),
    rpe: scale(1),
    avgHr: z.number().nullable(),
    maxHr: z.number().nullable(),
    maxPain: scale(0),
    strides: z.boolean().nullable(),
    tempo: z.boolean().nullable(),
    stravaUrl: z.string(),
    notes: z.string(),
    gymPick: z.strictObject({ date: IsoDate, locationId: z.string() }).nullable(),
  }),
})

export type KeptDraft = Pick<RunEntry, 'form' | 'editing'>

/** Keeps the form once something has been typed; an untouched one writes nothing. */
export function writeRunDraft(store: DraftStore, entry: RunEntry, today: IsoDate): void {
  if (!entry.touched) return
  try {
    store.setItem(RUN_DRAFT_KEY, JSON.stringify({ keptOn: today, editing: entry.editing, form: entry.form }))
  } catch {
    // Private browsing: the form still works, it just won't survive a reload.
  }
}

/**
 * The kept draft, or nothing. It is good for the day it was kept and the next one, while its run
 * (an edit) still exists or its day (a new run) can still be logged; anything else is removed.
 */
export function readRunDraft(store: DraftStore, at: { today: IsoDate; dates: readonly IsoDate[]; runs: readonly Pick<Run, 'id'>[] }): KeptDraft | null {
  try {
    const raw = store.getItem(RUN_DRAFT_KEY)
    if (raw === null) return null
    let json: unknown = null
    try {
      json = JSON.parse(raw)
    } catch {
      // Not ours: refused below.
    }
    const parsed = Stored.safeParse(json)
    if (parsed.success) {
      const { keptOn, editing, form } = parsed.data
      const fresh = keptOn === at.today || keptOn === addDays(at.today, -1)
      const stillThere = editing === null ? at.dates.includes(form.date) : at.runs.some((r) => r.id === editing)
      if (fresh && stillThere) return { form, editing }
    }
    store.removeItem(RUN_DRAFT_KEY)
    return null
  } catch {
    // Private browsing: nothing was stored.
    return null
  }
}

export function clearRunDraft(store: DraftStore): void {
  try {
    store.removeItem(RUN_DRAFT_KEY)
  } catch {
    // Private browsing: nothing was stored.
  }
}

/** What the logger opens on: an activity handed over by the Strava screen, else the kept draft, else an empty form for today. */
export function openingEntry(input: { handed: RunDraft | null; kept: KeptDraft | null; today: IsoDate }): RunEntry & { restored: boolean } {
  const { handed, kept, today } = input
  if (handed) return { form: formFromDraft(handed), editing: null, touched: true, restored: false }
  if (kept) return { ...kept, touched: true, restored: true }
  return { form: openForm(today), editing: null, touched: false, restored: false }
}

/** Above a restored new run: that it is not saved, and which day it is for. */
export function restoredWords(date: IsoDate, today: IsoDate): string {
  const day = date === today ? 'today' : shortDateWords(date)
  return `This is the run you were filling in, for ${day}. It isn’t saved yet.`
}
