import { describe, expect, it } from 'vitest'
import { sessionBackupLine, sideChangeAsks, sideChangeWords } from './safety.helpers.ts'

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

describe('sideChangeAsks', () => {
  it('asks while the log is still loading', () => {
    expect(sideChangeAsks(undefined)).toBe(true)
  })
  it('saves on one tap with nothing logged', () => {
    expect(sideChangeAsks({ setLogs: [], gateTests: [] })).toBe(false)
  })
  it('asks once a set or a gate test is logged', () => {
    expect(sideChangeAsks({ setLogs: [{}], gateTests: [] })).toBe(true)
    expect(sideChangeAsks({ setLogs: [], gateTests: [{}] })).toBe(true)
  })
})

describe('sideChangeWords', () => {
  it('full mode: the order, the budget, the symmetry, and that no set changes', () => {
    expect(sideChangeWords('full', 'left', 'right', false)).toEqual({
      lines: [
        'This would change the injured knee from the left knee to the right knee.',
        'From then on the right leg logs first and its reps set the left leg’s budget. Symmetry worked out from logged sets turns the other way round, past sessions included.',
        'No logged set changes: each keeps the leg it was logged on.',
      ],
      yes: 'Yes, the right knee is injured',
      keep: 'Keep the left knee',
    })
  })
  it('full mode with gate tests: their numbers stay as entered', () => {
    const words = sideChangeWords('full', 'right', 'left', true)
    expect(words.lines[0]).toBe('This would change the injured knee from the right knee to the left knee.')
    expect(words.lines[1]).toContain('the left leg logs first and its reps set the right leg’s budget')
    expect(words.lines).toHaveLength(4)
    expect(words.lines[3]).toBe('Saved gate tests keep their numbers as entered for the injured and the other leg, so they won’t match the new side.')
    expect(words.yes).toBe('Yes, the left knee is injured')
    expect(words.keep).toBe('Keep the right knee')
  })
  it('tester mode: no budget, no gates, no word of the engine', () => {
    const words = sideChangeWords('tester', 'left', 'right', true)
    expect(words.lines).toHaveLength(3)
    expect(words.lines[1]).toBe('From then on the right leg logs first. Symmetry worked out from logged sets turns the other way round, past sessions included.')
    for (const line of [...words.lines, words.yes, words.keep]) expect(line).not.toMatch(ENGINE_WORDS)
  })
})
