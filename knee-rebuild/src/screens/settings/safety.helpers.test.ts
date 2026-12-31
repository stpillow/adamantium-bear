import { describe, expect, it } from 'vitest'
import { sessionBackupLine } from './safety.helpers.ts'

const NY = 'America/New_York'
const TODAY = '2026-11-20'
/** Words tester mode must never say: nothing here reads the knee. */
const ENGINE_WORDS = /\bclean\b|\bhold\b|\bback[ -]off\b|prescri|engine|budget|suggest|\breads?\b|paus/i

describe('sessionBackupLine', () => {
  const set = { loggedAt: '2026-11-20T12:00:00.000Z' }
  const line = (over: Partial<Parameters<typeof sessionBackupLine>[0]>) =>
    sessionBackupLine({ lastExportedAt: undefined, sets: [set], finishedAt: undefined, today: TODAY, timeZone: NY, ...over })

  it('says nothing for a session with no sets', () => {
    expect(line({ sets: [] })).toBeNull()
  })
  it('says the phone has never exported', () => {
    expect(line({})).toBe('This session is only on this phone. No export from this phone yet.')
  })
  it('says how old the last export is when the session is newer', () => {
    expect(line({ lastExportedAt: '2026-11-15T15:00:00.000Z' })).toBe('This session is only on this phone. Last export: 5 days ago.')
  })
  it('says nothing once an export is later than every stamp', () => {
    expect(line({ lastExportedAt: '2026-11-20T13:00:00.000Z', finishedAt: '2026-11-20T12:30:00.000Z' })).toBeNull()
  })
  it('counts the finish when no set carries a time', () => {
    expect(line({ sets: [{}], finishedAt: '2026-11-20T12:00:00.000Z', lastExportedAt: '2026-11-19T15:00:00.000Z' })).toBe('This session is only on this phone. Last export: yesterday.')
  })
  it('uses no word of the engine', () => {
    expect(line({})).not.toMatch(ENGINE_WORDS)
  })
})
