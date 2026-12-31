import { describe, expect, it } from 'vitest'
import type { Run } from '../schema/index.ts'
import { canAttach, sameDayRuns } from './sameDayRuns.ts'

const run = (id: string, date: string, type: Run['type'] = 'long'): Run => ({ id, date, type, miles: 4, minutes: 38, effort: 'easy', maxPain: 1, strides: false, tempo: false })
const LINK = 'https://www.strava.com/activities/123'

describe('sameDayRuns', () => {
  it('gives that date’s runs only, in id order, without changing its input', () => {
    const runs = [run('run-b', '2026-11-20'), run('run-x', '2026-11-19'), run('run-a', '2026-11-20')]
    const before = [...runs]
    expect(sameDayRuns(runs, '2026-11-20').map((r) => r.id)).toEqual(['run-a', 'run-b'])
    expect(runs).toEqual(before)
  })
  it('picks neither of two runs on one day', () => {
    expect(sameDayRuns([run('a', '2026-11-20'), run('b', '2026-11-20')], '2026-11-20')).toHaveLength(2)
  })
})

describe('canAttach', () => {
  const activity = { type: 'long' as const, stravaUrl: LINK }
  it('takes an activity for an unlinked run, whatever each calls its type of run', () => {
    expect(canAttach(run('a', '2026-11-20'), activity)).toBe(true)
    expect(canAttach(run('a', '2026-11-20', 'easy'), activity)).toBe(true)
  })
  it('refuses a run that already has a link', () => {
    expect(canAttach({ ...run('a', '2026-11-20'), stravaUrl: 'https://www.strava.com/activities/9' }, activity)).toBe(false)
  })
  it('never crosses a swap and a run', () => {
    expect(canAttach(run('a', '2026-11-20', 'rower-swap'), activity)).toBe(false)
    expect(canAttach(run('a', '2026-11-20'), { type: 'rower-swap', stravaUrl: LINK })).toBe(false)
  })
  it('refuses an activity with no usable link or no type', () => {
    expect(canAttach(run('a', '2026-11-20'), { type: 'long', stravaUrl: '' })).toBe(false)
    expect(canAttach(run('a', '2026-11-20'), { type: 'long', stravaUrl: 'nonsense' })).toBe(false)
    expect(canAttach(run('a', '2026-11-20'), { type: null, stravaUrl: LINK })).toBe(false)
  })
})
