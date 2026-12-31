import { describe, expect, it } from 'vitest'
import type { HealthOffer } from '../rules/healthImport.ts'
import { listWords, offerWords } from './AppleHealth.helpers.ts'

const run: Extract<HealthOffer, { kind: 'run' }> = {
  kind: 'run',
  id: 'A1',
  draft: { date: '2026-12-22', type: 'easy', miles: 3.1, minutes: 30, rpe: null, avgHr: null, maxHr: null, stravaUrl: '', notes: '' },
  from: '',
  to: '',
  source: 'Apple Watch',
  typeGuessed: false,
  noDistance: false,
  alreadyLogged: false,
}

describe('offerWords', () => {
  it('says the day, what it logs as, and what Save waits on', () => {
    const words = offerWords(run)
    expect(words.title).toMatch(/Dec 22 · .*3\.1.*30/)
    expect(words.detail).toBe('Apple Watch. Max pain and effort to rate before it saves.')
  })
  it('says what to check: a guessed type, a missing distance, a run already logged', () => {
    expect(offerWords({ ...run, typeGuessed: true }).detail).toMatch(/Check the run type: it is a guess\.$/)
    expect(offerWords({ ...run, draft: { ...run.draft, miles: 0 }, noDistance: true }).detail).toMatch(/set the miles/)
    expect(offerWords({ ...run, alreadyLogged: true }).detail).toMatch(/^Apple Watch\. Looks already logged/)
  })
  it('a strength workout goes to its day', () => {
    const lift = { kind: 'lift', id: 'B', date: '2026-12-22', source: null } as const
    expect(offerWords({ ...lift, standing: 'unplanned' }).detail).toBe('Apple Health. No lift was planned that day, so it can’t be logged here.')
    expect(offerWords({ ...lift, standing: 'other-phase' }).detail).toMatch(/isn’t part of the current phase/)
    expect(offerWords({ ...lift, standing: 'loggable' }).detail).toBe('Apple Health. Log it from that day’s preview, with its sets.')
  })
})

describe('listWords', () => {
  it('counts what was left out, and says when there is nothing', () => {
    expect(listWords(2, 0, 14)).toBeNull()
    expect(listWords(2, 1, 14)).toBe('1 other workout left out: not a run, swap or lift.')
    expect(listWords(0, 0, 14)).toBe('Nothing to log from the last 14 days.')
    expect(listWords(0, 3, 14)).toBe('Nothing to log from the last 14 days. 3 other workouts left out: not a run, swap or lift.')
  })
})
