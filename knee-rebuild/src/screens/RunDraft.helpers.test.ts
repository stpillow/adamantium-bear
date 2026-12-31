import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { SWAP_KEY_PREFIX } from '../db/repo.ts'
import type { Run } from '../schema/index.ts'
import type { DraftStore } from './Koos.helpers.ts'
import { RUN_DRAFT_KEY, askForRun, clearRunDraft, openingEntry, readRunDraft, restoredWords, takeRunAsk, writeRunDraft } from './RunDraft.helpers.ts'
import { dateChoices, formFromRun, openForm, type RunEntry, type RunForm } from './RunLogger.helpers.ts'

/** A plain in-memory Storage slice. */
function fakeStore(seed: Record<string, string> = {}): DraftStore & { map: Map<string, string> } {
  const map = new Map(Object.entries(seed))
  return {
    map,
    get length() {
      return map.size
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}

const START = '2026-11-02'
const TODAY = '2026-11-18'
const dates = dateChoices(TODAY, START)
const form = (over: Partial<RunForm> = {}): RunForm => ({ ...openForm(TODAY), rpe: 4, maxPain: 2, minutes: 27 + 13 / 60, ...over })
const entry = (over: Partial<RunEntry> = {}): RunEntry => ({ form: form(), editing: null, touched: true, ...over })
const stored: Run = { id: 'run-2026-11-03', date: '2026-11-03', type: 'easy', miles: 3, minutes: 30, effort: 'easy', maxPain: 1, strides: false, tempo: false }
const read = (store: DraftStore, today = TODAY, runs: Run[] = []) => readRunDraft(store, { today, dates: dateChoices(today, START), runs })

describe('the run draft', () => {
  it('lives under the prefix Reset all data and an import clear', () => {
    expect(RUN_DRAFT_KEY.startsWith(SWAP_KEY_PREFIX)).toBe(true)
  })
  it('reads back the form and the edited run’s id', () => {
    const store = fakeStore()
    writeRunDraft(store, entry(), TODAY)
    expect(read(store)).toEqual({ form: form(), editing: null })
  })
  it('writes nothing for an untouched form, and leaves an earlier draft alone', () => {
    const store = fakeStore()
    writeRunDraft(store, entry(), TODAY)
    writeRunDraft(store, entry({ form: openForm(TODAY), touched: false }), TODAY)
    expect(read(store)?.form.rpe).toBe(4)
  })
  it('survives midnight once, then is dropped', () => {
    const store = fakeStore()
    writeRunDraft(store, entry({ form: form({ date: '2026-11-17' }) }), '2026-11-17')
    expect(read(store)).not.toBeNull()
    writeRunDraft(store, entry({ form: form({ date: '2026-11-16' }) }), '2026-11-16')
    expect(read(store)).toBeNull()
    expect(store.map.has(RUN_DRAFT_KEY)).toBe(false)
  })
  it('drops a new run’s draft whose day can no longer be logged', () => {
    const store = fakeStore()
    writeRunDraft(store, entry({ form: form({ date: '2026-11-03' }) }), TODAY)
    expect(dates).not.toContain('2026-11-03')
    expect(read(store)).toBeNull()
    expect(store.map.has(RUN_DRAFT_KEY)).toBe(false)
  })
  it('keeps an edit while its run exists, however old, and drops it once the run is gone', () => {
    const store = fakeStore()
    const edit = entry({ form: form({ date: '2026-11-03' }), editing: stored.id })
    writeRunDraft(store, edit, TODAY)
    expect(read(store, TODAY, [stored])).toEqual({ form: edit.form, editing: stored.id })
    expect(read(store, TODAY, [])).toBeNull()
    expect(store.map.has(RUN_DRAFT_KEY)).toBe(false)
  })
  it('refuses anything it did not write, without throwing', () => {
    const good = { keptOn: TODAY, editing: null, form: form() }
    for (const raw of ['not json', JSON.stringify({ ...good, extra: 1 }), JSON.stringify({ ...good, form: form({ maxPain: 11 }) }), JSON.stringify({ ...good, form: form({ rpe: 2.5 }) })]) {
      const store = fakeStore({ [RUN_DRAFT_KEY]: raw })
      expect(read(store), raw).toBeNull()
      expect(store.map.has(RUN_DRAFT_KEY), raw).toBe(false)
    }
  })
  it('keeps typed text the form refuses in words', () => {
    const store = fakeStore()
    writeRunDraft(store, entry({ form: form({ avgHr: 999, stravaUrl: 'nonsense' }) }), TODAY)
    expect(read(store)?.form).toMatchObject({ avgHr: 999, stravaUrl: 'nonsense' })
  })
  it('gives nothing, and does not throw, where storage refuses', () => {
    const refuses: DraftStore = {
      length: 0,
      key: () => null,
      getItem: () => {
        throw new Error('private')
      },
      setItem: () => {
        throw new Error('private')
      },
      removeItem: () => {
        throw new Error('private')
      },
    }
    expect(read(refuses)).toBeNull()
    expect(() => writeRunDraft(refuses, entry(), TODAY)).not.toThrow()
    expect(() => clearRunDraft(refuses)).not.toThrow()
  })
})

describe('openingEntry', () => {
  const handed = { date: TODAY, type: 'easy' as const, miles: 3, minutes: 30, rpe: 5, avgHr: null, maxHr: null, stravaUrl: 'https://www.strava.com/activities/9', notes: '' }
  const kept = { form: form(), editing: null }
  const none = { ask: null, today: TODAY, dates, runs: [] as Run[] }
  it('a Strava activity wins over a kept draft', () => {
    const opened = openingEntry({ handed, kept, ...none })
    expect(opened).toMatchObject({ editing: null, touched: true, restored: false })
    expect(opened.form.stravaUrl).toBe(handed.stravaUrl)
  })
  it('else the kept draft, said to be restored', () => {
    expect(openingEntry({ handed: null, kept, ...none })).toEqual({ ...kept, touched: true, restored: true })
  })
  it('else today’s empty form', () => {
    expect(openingEntry({ handed: null, kept: null, ...none })).toEqual({ form: openForm(TODAY), editing: null, touched: false, restored: false })
  })
})

describe('restoredWords', () => {
  it('says which day the kept run is for', () => {
    expect(restoredWords('2026-11-18', '2026-11-18')).toBe('This is the run you were filling in, for today. It isn’t saved yet.')
    expect(restoredWords('2026-11-17', '2026-11-18')).toBe('This is the run you were filling in, for Tuesday Nov 17. It isn’t saved yet.')
  })
})

describe('an ask from Week', () => {
  const kept = { form: form(), editing: null }
  const handed = { date: TODAY, type: 'easy' as const, miles: 3, minutes: 30, rpe: 5, avgHr: null, maxHr: null, stravaUrl: 'https://www.strava.com/activities/9', notes: '' }
  const at = { handed: null, kept, today: TODAY, dates, runs: [stored] }
  const edit = { kind: 'edit' as const, runId: stored.id }
  it('is taken once', () => {
    askForRun({ kind: 'edit', runId: 'r1' })
    expect(takeRunAsk()).toEqual({ kind: 'edit', runId: 'r1' })
    expect(takeRunAsk()).toBeNull()
  })
  it('loses to a Strava activity', () => {
    expect(openingEntry({ ...at, handed, ask: edit }).form.stravaUrl).toBe(handed.stravaUrl)
  })
  it('opens the run to edit, over a kept draft of something else', () => {
    expect(openingEntry({ ...at, ask: edit })).toEqual({ form: formFromRun(stored), editing: stored.id, touched: false, restored: false })
  })
  it('falls through when the run is gone', () => {
    const ask = { kind: 'edit' as const, runId: 'gone' }
    expect(openingEntry({ ...at, ask })).toMatchObject({ editing: null, restored: true })
    expect(openingEntry({ ...at, kept: null, ask })).toEqual({ form: openForm(TODAY), editing: null, touched: false, restored: false })
  })
  it('opens the day to log, and falls through for a day that can’t be', () => {
    expect(openingEntry({ ...at, ask: { kind: 'log', date: '2026-11-11' } })).toEqual({ form: openForm('2026-11-11'), editing: null, touched: false, restored: false })
    expect(openingEntry({ ...at, ask: { kind: 'log', date: '2026-11-03' } })).toMatchObject({ restored: true })
  })
  it('opens the kept draft when it is of the same thing', () => {
    const keptEdit = { form: form({ date: stored.date, maxPain: 5 }), editing: stored.id }
    expect(openingEntry({ ...at, kept: keptEdit, ask: edit })).toEqual({ ...keptEdit, touched: true, restored: true })
    expect(openingEntry({ ...at, ask: { kind: 'log', date: TODAY } })).toEqual({ ...kept, touched: true, restored: true })
  })
})
