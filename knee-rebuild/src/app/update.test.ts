import { describe, expect, it } from 'vitest'
import { UPDATE_CHECK_EVERY_MS, updateCheckDue, type UpdateCheckInput } from './update.ts'

const HOUR = 60 * 60 * 1000
const LAUNCH = Date.UTC(2026, 10, 3, 14, 0, 0)
/** The app in front, online, on Today, an hour and a minute after its last check. */
const due: UpdateCheckInput = { now: LAUNCH + HOUR + 60_000, lastCheckAt: LAUNCH, visible: true, online: true, installing: false, route: 'today' }

describe('updateCheckDue: when an open app asks whether a new version was deployed (hardening rob-3)', () => {
  it('asks about once an hour, counted from the last check (launch is one)', () => {
    expect(UPDATE_CHECK_EVERY_MS).toBe(HOUR)
    expect(updateCheckDue(due)).toBe(true)
    expect(updateCheckDue({ ...due, now: LAUNCH + HOUR })).toBe(true)
    expect(updateCheckDue({ ...due, now: LAUNCH + HOUR - 1 })).toBe(false)
    expect(updateCheckDue({ ...due, now: LAUNCH })).toBe(false)
  })

  it('never while the app is in the background: the prompt arrives when it comes forward, not behind a locked screen', () => {
    expect(updateCheckDue({ ...due, visible: false })).toBe(false)
  })

  it('never offline, and never while a new worker is already being installed', () => {
    expect(updateCheckDue({ ...due, online: false })).toBe(false)
    expect(updateCheckDue({ ...due, installing: true })).toBe(false)
  })

  it('never on the session runner: the prompt is a banner at the top, and must not move the page under a thumb mid-set', () => {
    expect(updateCheckDue({ ...due, route: 'session' })).toBe(false)
    for (const route of ['today', 'week', 'progress', 'gates', 'more', 'settings', 'morning', 'run', 'koos', 'welcome'] as const) expect(updateCheckDue({ ...due, route }), route).toBe(true)
  })

  it('a clock that went backwards (a time-zone change, a corrected clock) waits rather than asking in a loop', () => {
    expect(updateCheckDue({ ...due, now: LAUNCH - HOUR })).toBe(false)
  })
})
