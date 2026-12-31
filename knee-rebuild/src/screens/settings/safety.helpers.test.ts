import { describe, expect, it } from 'vitest'
import { BACKUP_TABLES, type BackupTable } from '../../rules/backup.ts'
import { alsoErasedWords, importLossWords, resetStakes, sessionBackupLine, sideChangeAsks, sideChangeWords, startDatePreviewLines } from './safety.helpers.ts'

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

describe('startDatePreviewLines', () => {
  const effect = { weekNow: 6, weekThen: 5, deloadNow: false, deloadThen: false, movesDropped: 0, phaseWeekLost: false, stopsToday: false }

  it('says the week then and the week now', () => {
    expect(startDatePreviewLines(effect, '2026-12-09', '2026-11-09')).toEqual(['With Monday Nov 9 as the start, today would be in week 5, not week 6.'])
  })
  it('says a deload week gained', () => {
    expect(startDatePreviewLines({ ...effect, weekThen: 4, deloadThen: true }, '2026-12-09', '2026-11-16')).toEqual([
      'With Monday Nov 16 as the start, today would be in week 4, not week 6. That makes this a deload week.',
    ])
  })
  it('says a deload week lost', () => {
    expect(startDatePreviewLines({ ...effect, weekNow: 4, weekThen: 3, deloadNow: true }, '2026-11-25', '2026-11-09')).toEqual([
      'With Monday Nov 9 as the start, today would be in week 3, not week 4. This would stop being a deload week.',
    ])
  })
  it('a program that would have started', () => {
    expect(startDatePreviewLines({ ...effect, weekNow: 0, weekThen: 1 }, '2026-11-04', '2026-11-02')).toEqual([
      'With Monday Nov 2 as the start, today would be in week 1; the program hasn’t started yet.',
    ])
  })
  it('a start moved past today, with something logged', () => {
    expect(startDatePreviewLines({ ...effect, weekThen: 0, stopsToday: true }, '2026-12-09', '2026-12-14')).toEqual([
      'With Monday Dec 14 as the start, week 1 would be 5 days away; today is in week 6 now.',
      'Something is already logged, and Today would have no session until Monday Dec 14.',
    ])
  })
  it('both before the start', () => {
    expect(startDatePreviewLines({ ...effect, weekNow: 0, weekThen: -1 }, '2026-10-28', '2026-11-09')).toEqual(['With Monday Nov 9 as the start, week 1 would be 12 days away.'])
    expect(startDatePreviewLines({ ...effect, weekNow: 0, weekThen: 0 }, '2026-11-08', '2026-11-09')).toEqual(['With Monday Nov 9 as the start, week 1 would be 1 day away.'])
  })
  it('says the year when it is not this one', () => {
    expect(startDatePreviewLines({ ...effect, weekNow: 6, weekThen: -50 }, '2026-12-09', '2027-11-29')).toEqual([
      'With Monday Nov 29, 2027 as the start, week 1 would be 355 days away; today is in week 6 now.',
    ])
  })
  it('names dropped moves and that changing back will not restore them', () => {
    expect(startDatePreviewLines({ ...effect, movesDropped: 1 }, '2026-12-09', '2026-11-09')[1]).toBe(
      '1 session move would be dropped, since it is for a week before the new week 1. Changing the date back won’t bring it back.',
    )
    expect(startDatePreviewLines({ ...effect, movesDropped: 2 }, '2026-12-09', '2026-11-09')[1]).toBe(
      '2 session moves would be dropped, since they are for weeks before the new week 1. Changing the date back won’t bring them back.',
    )
  })
  it('names a lost phase-entered week', () => {
    expect(startDatePreviewLines({ ...effect, phaseWeekLost: true }, '2026-12-09', '2026-11-09')[1]).toBe(
      'This phase was entered before the new week 1, so it would count from week 1. Changing the date back won’t undo that.',
    )
  })
})

describe('resetStakes', () => {
  const stakes = (cover: Parameters<typeof resetStakes>[0], at?: string) => resetStakes(cover, at, TODAY, NY)

  it('never exported leads with it and offers the export', () => {
    expect(stakes('never-exported')).toEqual({ lead: 'No export from this phone yet, so this is the only copy.', line: null, offerExport: true })
  })
  it('behind leads with the age of the export', () => {
    expect(stakes('behind', '2026-11-11T15:00:00.000Z')).toEqual({ lead: 'Last export: 9 days ago. What was logged since then isn’t in that file.', line: null, offerExport: true })
  })
  it('covered says it quietly, with no extra button', () => {
    expect(stakes('covered', '2026-11-20T15:00:00.000Z')).toEqual({ lead: null, line: 'Last export: today. Anything logged or changed after that file was written isn’t in it.', offerExport: false })
  })
  it('nothing logged says when the last export was', () => {
    expect(stakes('nothing-logged')).toEqual({ lead: null, line: 'No export from this phone yet.', offerExport: false })
  })
})

describe('alsoErasedWords', () => {
  const counts = (over: Partial<Record<BackupTable, number>>) => ({ ...(Object.fromEntries(BACKUP_TABLES.map((t) => [t, 0])) as Record<BackupTable, number>), ...over })

  it('is nothing with no readings or questionnaires', () => {
    expect(alsoErasedWords(counts({ setLogs: 4 }))).toBeNull()
  })
  it('names the three the counts line leaves out', () => {
    expect(alsoErasedWords(counts({ koosEntries: 2, aclRsiEntries: 1, vo2Readings: 3 }))).toBe('Plus 3 VO2 max readings, 2 KOOS entries and 1 ACL-RSI entry.')
    expect(alsoErasedWords(counts({ koosEntries: 1 }))).toBe('Plus 1 KOOS entry.')
  })
})

describe('importLossWords', () => {
  const lost = [
    { table: 'workouts' as const, count: 1 },
    { table: 'setLogs' as const, count: 8 },
  ]
  const first = 'It would erase 1 session and 8 sets on this phone that the file doesn’t have.'

  it('is nothing when nothing would be lost', () => {
    expect(importLossWords([], null, '2026-12-22')).toBeNull()
  })
  it('names the newest day lost', () => {
    expect(importLossWords(lost, '2026-12-21', '2026-12-22')).toBe(`${first} The newest is from Monday Dec 21.`)
  })
  it('says the counts alone with no date', () => {
    expect(importLossWords(lost, null, '2026-12-22')).toBe(first)
  })
  it('says the year when it is not this one', () => {
    expect(importLossWords(lost, '2026-12-28', '2027-01-04')).toBe(`${first} The newest is from Monday Dec 28, 2026.`)
  })
})
