import { beforeEach, describe, expect, it, vi } from 'vitest'
import { program } from '../program/program.ts'
import type { FirstRunIo } from './firstRun.ts'
import { newFirstRunDraft, type FirstRunDraft } from './Welcome.helpers.ts'

const TUESDAY = '2026-11-03'
const KEY = 'knee-rebuild:first-run'
const todayFor = () => TUESDAY
const draft: FirstRunDraft = { ...newFirstRunDraft(TUESDAY, 'America/New_York', program), injuredSide: 'left', seen: ['side'] }

function fakeStore() {
  const map = new Map<string, string>()
  const io: FirstRunIo = {
    storage: () => ({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
    }),
  }
  return { map, io }
}

/** A reload: the module again, with nothing in memory. */
async function reload() {
  vi.resetModules()
  return import('./firstRun.ts')
}

beforeEach(() => {
  vi.resetModules()
})

describe('first run’s answers kept over a reload', () => {
  it('come back after one', async () => {
    const { io } = fakeStore()
    ;(await reload()).keepFirstRunDraft(draft, io)
    expect((await reload()).firstRunDraft(program, todayFor, io)).toEqual(draft)
  })
  it('are gone once forgotten', async () => {
    const { map, io } = fakeStore()
    const first = await reload()
    first.keepFirstRunDraft(draft, io)
    first.forgetFirstRunDraft(io)
    expect(map.has(KEY)).toBe(false)
    expect((await reload()).firstRunDraft(program, todayFor, io)).toBeNull()
  })
  it('stay in memory when storage throws or there is none', async () => {
    const broken = () => {
      throw new Error('QuotaExceededError')
    }
    const ios: FirstRunIo[] = [{ storage: () => ({ getItem: broken, setItem: broken, removeItem: broken }) }, { storage: () => null }]
    for (const io of ios) {
      const run = await reload()
      expect(run.firstRunDraft(program, todayFor, io)).toBeNull()
      expect(() => run.keepFirstRunDraft(draft, io)).not.toThrow()
      expect(run.firstRunDraft(program, todayFor, io)).toEqual(draft)
      expect(() => run.forgetFirstRunDraft(io)).not.toThrow()
      expect(run.firstRunDraft(program, todayFor, io)).toBeNull()
    }
  })
  it('a corrupt stored string is no draft', async () => {
    const { map, io } = fakeStore()
    map.set(KEY, '{"injuredSide":')
    expect((await reload()).firstRunDraft(program, todayFor, io)).toBeNull()
  })
  it('without a window, nothing throws', async () => {
    const run = await reload()
    expect(run.firstRunDraft(program, todayFor)).toBeNull()
    expect(() => run.keepFirstRunDraft(draft)).not.toThrow()
    expect(() => run.forgetFirstRunDraft()).not.toThrow()
  })
})
