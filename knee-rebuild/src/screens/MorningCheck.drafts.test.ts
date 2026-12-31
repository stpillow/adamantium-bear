import { describe, expect, it } from 'vitest'
import { SWAP_KEY_PREFIX } from '../db/repo.ts'
import { MORNING_DRAFT_PREFIX, clearCheckDraft, dropOldCheckDrafts, readCheckDraft, writeCheckDraft } from './MorningCheck.drafts.ts'
import { cleanCheckDraft, emptyForm, sameForm, type CheckForm } from './MorningCheck.helpers.ts'

/** A plain in-memory Storage slice. */
function fakeStore(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    get length() {
      return map.size
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}

const key = (morning: string) => `${MORNING_DRAFT_PREFIX}${morning}`
const typed = (over: Partial<CheckForm> = {}): CheckForm => ({ ...emptyForm(), visibleSwelling: true, painChangePoints: 2, redFlags: ['locking'], tags: ['brace'], notes: 'tight', ...over })

describe('the morning check’s draft', () => {
  it('lives under the prefix Reset and an import clear', () => {
    expect(MORNING_DRAFT_PREFIX.startsWith(SWAP_KEY_PREFIX)).toBe(true)
  })

  it('comes back for its own morning only, unanswered questions still unanswered', () => {
    const store = fakeStore()
    writeCheckDraft(store, '2026-11-04', typed(), emptyForm())
    expect(readCheckDraft(store, '2026-11-04')).toEqual(typed())
    expect(readCheckDraft(store, '2026-11-04')?.warmth).toBeNull()
    expect(readCheckDraft(store, '2026-11-05')).toBeNull()
  })

  it('is removed when the form is back to how it opened', () => {
    const store = fakeStore()
    for (const opening of [emptyForm(), typed({ warmth: false })]) {
      writeCheckDraft(store, '2026-11-04', { ...opening, notes: 'changed' }, opening)
      expect(store.map.size).toBe(1)
      writeCheckDraft(store, '2026-11-04', { ...opening }, opening)
      expect(store.map.size).toBe(0)
    }
  })

  it('compares every field, the order of flags and tags aside', () => {
    const a = typed({ redFlags: ['a', 'b'], tags: ['brace', 'nsaid'] })
    expect(sameForm(a, { ...a, redFlags: ['b', 'a'], tags: ['nsaid', 'brace'] })).toBe(true)
    const others: Partial<CheckForm>[] = [{ stiffnessUnder30Min: true }, { worseThanYesterday: true }, { visibleSwelling: false }, { warmth: true }, { painChangePoints: 1 }, { redFlags: ['a'] }, { tags: [] }, { notes: '' }]
    for (const over of others) expect(sameForm(a, { ...a, ...over }), JSON.stringify(over)).toBe(false)
  })

  it('reads back only what a form can hold, never guessing an answer', () => {
    expect(cleanCheckDraft({ stiffnessUnder30Min: 'yes', worseThanYesterday: 0, visibleSwelling: true, painChangePoints: 2.5, redFlags: ['a', 3], tags: 'brace', notes: 4 })).toEqual({ ...emptyForm(), visibleSwelling: true, redFlags: ['a'] })
    expect(cleanCheckDraft({ painChangePoints: 11 })?.painChangePoints).toBe(0)
    expect(cleanCheckDraft({ painChangePoints: -10 })?.painChangePoints).toBe(-10)
    for (const raw of [null, [], 'text', 3]) expect(cleanCheckDraft(raw)).toBeNull()
    expect(readCheckDraft(fakeStore({ [key('2026-11-04')]: '{not json' }), '2026-11-04')).toBeNull()
  })

  it('never throws when storage does', () => {
    const boom = () => {
      throw new Error('private browsing')
    }
    const store = { length: 1, key: boom, getItem: boom, setItem: boom, removeItem: boom }
    expect(readCheckDraft(store, '2026-11-04')).toBeNull()
    expect(() => writeCheckDraft(store, '2026-11-04', typed(), emptyForm())).not.toThrow()
    expect(() => writeCheckDraft(store, '2026-11-04', emptyForm(), emptyForm())).not.toThrow()
    expect(() => clearCheckDraft(store, '2026-11-04')).not.toThrow()
    expect(() => dropOldCheckDrafts(store, '2026-11-04')).not.toThrow()
  })

  it('drops mornings too old for a late check, and nothing else', () => {
    const store = fakeStore({ [key('2026-11-05')]: '{}', [key('not-a-date')]: '{}', [key('2026-11-06')]: '{}', [key('2026-11-20')]: '{}', 'other-app:2026-01-01': 'x' })
    dropOldCheckDrafts(store, '2026-11-20')
    expect([...store.map.keys()].sort()).toEqual([key('2026-11-06'), key('2026-11-20'), 'other-app:2026-01-01'].sort())
  })

  it('clears one morning’s draft', () => {
    const store = fakeStore({ [key('2026-11-04')]: '{}', [key('2026-11-05')]: '{}' })
    clearCheckDraft(store, '2026-11-04')
    expect([...store.map.keys()]).toEqual([key('2026-11-05')])
  })
})
