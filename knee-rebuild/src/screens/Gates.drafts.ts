/*
 * Gate test values and notes typed but not yet saved, kept on the phone for the day, so a tab tap,
 * a questionnaire or a reload never loses numbers that can't be read again. Pure: the storage is
 * handed in, and every read and write is guarded, since private browsing throws.
 */
import type { Gate, GateItem, IsoDate } from '../schema/index.ts'
import { LOAD_MAX, TRIAL_MAX_IN, TRIAL_MAX_S, sameForm, type SymmetryForm, type Trial } from './Gates.helpers.ts'

/** Must extend src/db/repo.ts's SWAP_KEY_PREFIX, which forgetSwaps clears on Reset and import; a test pins the two together. */
export const GATE_DRAFT_PREFIX = 'knee-rebuild:swaps:gate-draft:'

export type GateDraftStore = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>

/** All keyed by gate item id. */
export interface GateDrafts {
  forms: Record<string, SymmetryForm>
  lastSaved: Record<string, SymmetryForm>
  notes: Record<string, string>
}

export function emptyGateDrafts(): GateDrafts {
  return { forms: {}, lastSaved: {}, notes: {} }
}

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null && !Array.isArray(raw)

/** A stored form, kept only when both sides hold the item's number of values; a value out of range is not entered, never guessed. */
function cleanForm(raw: unknown, item: GateItem): SymmetryForm | null {
  if (!isRecord(raw)) return null
  const count = item.trials ?? 1
  const max = item.trials === undefined ? LOAD_MAX : item.timed === true ? TRIAL_MAX_S : TRIAL_MAX_IN
  const side = (values: unknown): Trial[] | null => {
    if (!Array.isArray(values) || values.length !== count) return null
    return values.map((v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null))
  }
  const injured = side(raw.injured)
  const other = side(raw.other)
  return injured && other ? { injured, other } : null
}

export function cleanGateDrafts(raw: unknown, items: readonly GateItem[]): GateDrafts {
  const out = emptyGateDrafts()
  if (!isRecord(raw)) return out
  for (const item of items) {
    if (item.evaluator !== 'symmetry') continue
    const stored = raw[item.id]
    if (!isRecord(stored)) continue
    const form = cleanForm(stored.form, item)
    const lastSaved = cleanForm(stored.lastSaved, item)
    if (form) out.forms[item.id] = form
    if (lastSaved) out.lastSaved[item.id] = lastSaved
    if (typeof stored.note === 'string' && stored.note !== '') out.notes[item.id] = stored.note
  }
  return out
}

const keyFor = (today: IsoDate, gate: Gate) => `${GATE_DRAFT_PREFIX}${today}:${gate.number}`

/** Today's drafts for a gate; a failed read is empty, never an error. */
export function readGateDrafts(store: GateDraftStore, today: IsoDate, gate: Gate | null): GateDrafts {
  if (!gate) return emptyGateDrafts()
  try {
    const raw = store.getItem(keyFor(today, gate))
    return raw === null ? emptyGateDrafts() : cleanGateDrafts(JSON.parse(raw), gate.items)
  } catch {
    return emptyGateDrafts()
  }
}

/** Writes what is unsaved. An item with nothing unsaved (no form, or the one last saved, and no note) is left out; with none, the key goes. */
export function writeGateDrafts(store: GateDraftStore, today: IsoDate, gate: Gate, state: GateDrafts): void {
  const out: Record<string, { form: SymmetryForm | null; lastSaved: SymmetryForm | null; note: string }> = {}
  for (const item of gate.items) {
    if (item.evaluator !== 'symmetry') continue
    const form = state.forms[item.id] ?? null
    const lastSaved = state.lastSaved[item.id] ?? null
    const note = state.notes[item.id] ?? ''
    const unchanged = form === null || (lastSaved !== null && sameForm(form, lastSaved))
    if (unchanged && note.trim() === '') continue
    out[item.id] = { form, lastSaved, note }
  }
  try {
    if (Object.keys(out).length === 0) store.removeItem(keyFor(today, gate))
    else store.setItem(keyFor(today, gate), JSON.stringify(out))
  } catch {
    // Private browsing: the form still works, it just won't survive a reload.
  }
}

function removeWhere(store: GateDraftStore, drop: (key: string) => boolean): void {
  try {
    const keys: string[] = []
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)
      if (key?.startsWith(GATE_DRAFT_PREFIX) && drop(key)) keys.push(key)
    }
    for (const key of keys) store.removeItem(key)
  } catch {
    // Private browsing: nothing was stored.
  }
}

/** Drops every draft that isn't today's, called on open: a saved test is dated today, and best of three must not mix two days. */
export function dropOtherGateDrafts(store: GateDraftStore, today: IsoDate): void {
  removeWhere(store, (key) => !key.startsWith(`${GATE_DRAFT_PREFIX}${today}:`))
}

/** Every gate draft, after a phase advance. */
export function clearGateDrafts(store: GateDraftStore): void {
  removeWhere(store, () => true)
}
