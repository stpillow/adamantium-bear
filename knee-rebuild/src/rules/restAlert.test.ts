import { describe, expect, it } from 'vitest'
import { restAlertAt } from './restAlert.ts'

const START = Date.parse('2026-12-25T15:00:00.000Z')

describe('restAlertAt', () => {
  it('is the end of the rest, counted from the set and not from now', () => {
    expect(restAlertAt({ startedAt: START, skipped: null, seconds: 90, setsLeft: true }, START)).toBe(START + 90_000)
    expect(restAlertAt({ startedAt: START, skipped: null, seconds: 90, setsLeft: true }, START + 60_000)).toBe(START + 90_000)
  })
  it('is null with nothing resting, or a stamp that does not read', () => {
    expect(restAlertAt({ startedAt: null, skipped: null, seconds: 90, setsLeft: true }, START)).toBeNull()
    expect(restAlertAt({ startedAt: Number.NaN, skipped: null, seconds: 90, setsLeft: true }, START)).toBeNull()
  })
  it('is null once the rest is over, so an old session never alerts on opening', () => {
    expect(restAlertAt({ startedAt: START, skipped: null, seconds: 90, setsLeft: true }, START + 90_000)).toBeNull()
    expect(restAlertAt({ startedAt: START, skipped: null, seconds: 0, setsLeft: true }, START)).toBeNull()
  })
  it('is null for the rest that was skipped, and only that one', () => {
    expect(restAlertAt({ startedAt: START, skipped: START, seconds: 90, setsLeft: true }, START)).toBeNull()
    expect(restAlertAt({ startedAt: START, skipped: START - 200_000, seconds: 90, setsLeft: true }, START)).toBe(START + 90_000)
  })
  it('is null after the last set of the session: there is no next set to call him to', () => {
    expect(restAlertAt({ startedAt: START, skipped: null, seconds: 90, setsLeft: false }, START)).toBeNull()
  })
})
