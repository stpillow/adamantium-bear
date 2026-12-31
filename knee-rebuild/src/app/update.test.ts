import { describe, expect, it } from 'vitest'
import { UPDATE_CHECK_EVERY_MS, promptShows, reloadConsent, updateCheckDue, type UpdateCheckInput } from './update.ts'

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

describe('reloadConsent: a window reloads for a new version only when its own Reload now was tapped (hardening rob-7)', () => {
  it('the window that asked: the tap activates the waiting worker, and its takeover reloads the page', () => {
    const consent = reloadConsent()
    expect(consent.tap()).toBe('activate')
    expect(consent.takeover()).toBe('reload')
  })

  it('a window that did not ask stays as it is when another window brings the new worker in', () => {
    const consent = reloadConsent()
    expect(consent.takeover()).toBe('stay')
    // However often the worker reports it.
    expect(consent.takeover()).toBe('stay')
  })

  it('and its own Reload now is then a plain reload: the worker it would wake is already in charge', () => {
    const consent = reloadConsent()
    consent.takeover()
    expect(consent.tap()).toBe('reload')
  })

  it('a second tap while the worker is still coming in asks again rather than reloading early', () => {
    const consent = reloadConsent()
    expect(consent.tap()).toBe('activate')
    expect(consent.tap()).toBe('activate')
    expect(consent.takeover()).toBe('reload')
  })
})

describe('whether the prompt shows', () => {
  it('shows a waiting version on any screen but the session runner', () => {
    expect(promptShows(true, false)).toBe(true)
  })
  it('is held while the runner is on screen, so it never moves the page mid-set', () => {
    expect(promptShows(true, true)).toBe(false)
  })
  it('shows nothing with no version waiting', () => {
    expect(promptShows(false, false)).toBe(false)
    expect(promptShows(false, true)).toBe(false)
  })
})
