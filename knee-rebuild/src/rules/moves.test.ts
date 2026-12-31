import { describe, expect, it } from 'vitest'
import type { SessionMove } from '../schema/index.ts'
import { dateOf } from './calendar.ts'
import { dayMovable, loggedOn, moveAllowed, rebaseMoves, startDateEffect, undoableMove, type MoveContext, rebaseWeekNumber, weekShift } from './moves.ts'

// Start Monday Nov 2 2026: week 1 runs Nov 2 (Mon) to Nov 8 (Sun).
const base: MoveContext = { startDate: '2026-11-02', week: 1, currentWeek: 1, runs: [], workouts: [] }

describe('loggedOn', () => {
  it('counts runs and any workout that was started', () => {
    expect(loggedOn('2026-11-03', [{ date: '2026-11-03' }], [])).toBe(true)
    expect(loggedOn('2026-11-03', [], [{ date: '2026-11-03', status: 'finished' }])).toBe(true)
    expect(loggedOn('2026-11-03', [], [{ date: '2026-11-03', status: 'abandoned' }])).toBe(true)
    expect(loggedOn('2026-11-03', [], [{ date: '2026-11-03', status: 'in-progress' }])).toBe(true)
  })
  it('ignores planned workouts and other dates', () => {
    expect(loggedOn('2026-11-03', [{ date: '2026-11-04' }], [{ date: '2026-11-03', status: 'planned' }])).toBe(false)
  })
})

describe('dayMovable', () => {
  it('allows an empty day in the current or a later week', () => {
    expect(dayMovable(base, 'tue')).toEqual({ allowed: true })
    expect(dayMovable({ ...base, week: 3 }, 'tue')).toEqual({ allowed: true })
  })
  it('allows a missed day with nothing logged, so a missed session can be made up', () => {
    expect(dayMovable({ ...base, currentWeek: 1 }, 'mon')).toEqual({ allowed: true })
  })
  it('refuses a day with a finished session, so Today never offers it twice', () => {
    const ctx = { ...base, workouts: [{ date: '2026-11-03', status: 'finished' as const }] }
    const v = dayMovable(ctx, 'tue')
    expect(v.allowed).toBe(false)
    expect(v.allowed ? '' : v.reason).toContain('Tuesday')
  })
  it('refuses a day with a session still open', () => {
    expect(dayMovable({ ...base, workouts: [{ date: '2026-11-05', status: 'in-progress' }] }, 'thu').allowed).toBe(false)
  })
  it('refuses a day with a run logged', () => {
    expect(dayMovable({ ...base, runs: [{ date: '2026-11-08' }] }, 'sun').allowed).toBe(false)
  })
  it('refuses every day of a finished week', () => {
    const v = dayMovable({ ...base, week: 1, currentWeek: 2 }, 'sat')
    expect(v).toEqual({ allowed: false, reason: 'That week is over; its days stay as they happened.' })
  })
  it('allows moves before the program starts', () => {
    expect(dayMovable({ ...base, currentWeek: 0 }, 'tue')).toEqual({ allowed: true })
  })
})

describe('moveAllowed', () => {
  it('needs two different days', () => {
    expect(moveAllowed(base, 'tue', 'tue').allowed).toBe(false)
  })
  it('needs both days free', () => {
    const ctx = { ...base, workouts: [{ date: '2026-11-03', status: 'finished' as const }] }
    expect(moveAllowed(ctx, 'tue', 'thu').allowed).toBe(false)
    expect(moveAllowed(ctx, 'thu', 'tue').allowed).toBe(false)
    expect(moveAllowed(ctx, 'thu', 'sat')).toEqual({ allowed: true })
  })
})

describe('undoableMove', () => {
  const moves: SessionMove[] = [
    { id: 'move-000001', week: 1, dayA: 'tue', dayB: 'wed' },
    { id: 'move-000002', week: 1, dayA: 'thu', dayB: 'sat' },
    { id: 'move-000003', week: 2, dayA: 'tue', dayB: 'thu' },
  ]
  it('offers only the latest move of the week', () => {
    expect(undoableMove(base, moves)).toBe('move-000002')
    expect(undoableMove({ ...base, week: 2 }, moves)).toBe('move-000003')
  })
  it('skips moves of a day onto itself', () => {
    expect(undoableMove(base, [...moves, { id: 'move-000004', week: 1, dayA: 'fri', dayB: 'fri' }])).toBe('move-000002')
  })
  it('offers nothing once either day of the latest move has something logged', () => {
    expect(undoableMove({ ...base, workouts: [{ date: '2026-11-07', status: 'finished' }] }, moves)).toBeNull()
  })
  it('offers nothing in a finished week or a week without moves', () => {
    expect(undoableMove({ ...base, currentWeek: 2 }, moves)).toBeNull()
    expect(undoableMove({ ...base, week: 5 }, moves)).toBeNull()
  })
})

describe('rebaseMoves', () => {
  const moves: SessionMove[] = [
    { id: 'move-000001', week: 1, dayA: 'mon', dayB: 'tue' },
    { id: 'move-000002', week: 2, dayA: 'thu', dayB: 'fri' },
    { id: 'move-000003', week: 3, dayA: 'wed', dayB: 'sat' },
  ]
  it('a later start keeps each move on its calendar dates and drops what lands before week 1', () => {
    const rebased = rebaseMoves(moves, '2026-11-02', '2026-11-09')
    expect(rebased).toEqual({
      moves: [
        { id: 'move-000002', week: 1, dayA: 'thu', dayB: 'fri' },
        { id: 'move-000003', week: 2, dayA: 'wed', dayB: 'sat' },
      ],
      dropped: 1,
    })
    expect(dateOf('2026-11-09', 1, 'thu')).toBe(dateOf('2026-11-02', 2, 'thu'))
  })
  it('an earlier start moves every week number up and drops nothing', () => {
    expect(rebaseMoves(moves, '2026-11-09', '2026-10-26')).toEqual({ moves: moves.map((m) => ({ ...m, week: m.week + 2 })), dropped: 0 })
  })
  it('the same start changes nothing', () => {
    expect(rebaseMoves(moves, '2026-11-02', '2026-11-02')).toEqual({ moves, dropped: 0 })
  })
  it('keeps the order, so Undo still takes back the latest move', () => {
    const rebased = rebaseMoves([...moves, { id: 'move-000004', week: 2, dayA: 'mon', dayB: 'sun' }], '2026-11-02', '2026-11-09')
    expect(rebased.moves.map((m) => m.id)).toEqual(['move-000002', 'move-000003', 'move-000004'])
    expect(undoableMove({ ...base, startDate: '2026-11-09', week: 1, currentWeek: 0 }, rebased.moves)).toBe('move-000004')
  })
  it('refuses start dates that are not whole weeks apart, since weekdays would not line up', () => {
    expect(() => rebaseMoves(moves, '2026-11-02', '2026-11-10')).toThrow(RangeError)
  })
})

describe('rebaseWeekNumber', () => {
  it('keeps a stored week on its calendar week when the start date moves', () => {
    // Phase 2 entered in week 4 under a Nov 2 start (Nov 23). A Nov 9 start makes Nov 23 week 3.
    expect(weekShift('2026-11-02', '2026-11-09')).toBe(-1)
    expect(rebaseWeekNumber(4, '2026-11-02', '2026-11-09')).toBe(3)
    expect(rebaseWeekNumber(4, '2026-11-02', '2026-10-26')).toBe(5)
    expect(rebaseWeekNumber(4, '2026-11-02', '2026-11-02')).toBe(4)
  })
  it('never goes below week 1', () => {
    expect(rebaseWeekNumber(1, '2026-11-02', '2026-11-30')).toBe(1)
  })
  it('refuses dates that are not whole weeks apart', () => {
    expect(() => rebaseWeekNumber(4, '2026-11-02', '2026-11-05')).toThrow(RangeError)
  })
})

describe('startDateEffect', () => {
  const base = { today: '2026-12-09', from: '2026-11-02', moves: [] as SessionMove[], phaseEnteredWeek: 1, logged: true }
  const move = (week: number): SessionMove => ({ id: `m-${week}`, week, dayA: 'tue', dayB: 'wed' })

  it('says the week now and the week then', () => {
    expect(startDateEffect({ ...base, to: '2026-11-09' })).toEqual({ weekNow: 6, weekThen: 5, deloadNow: false, deloadThen: false, movesDropped: 0, phaseWeekLost: false, stopsToday: false })
  })
  it('says a deload week gained or lost', () => {
    expect(startDateEffect({ ...base, to: '2026-11-16' })).toMatchObject({ weekThen: 4, deloadThen: true })
    expect(startDateEffect({ ...base, today: '2026-11-25', to: '2026-11-09' })).toMatchObject({ weekNow: 4, deloadNow: true, weekThen: 3, deloadThen: false })
  })
  it('a start after today stops Today only once something is logged', () => {
    expect(startDateEffect({ ...base, to: '2026-12-14' })).toMatchObject({ weekThen: 0, stopsToday: true })
    expect(startDateEffect({ ...base, to: '2026-12-14', logged: false })).toMatchObject({ stopsToday: false })
  })
  it('counts the moves that would be dropped', () => {
    expect(startDateEffect({ ...base, moves: [move(1), move(3)], to: '2026-11-09' })).toMatchObject({ movesDropped: 1 })
  })
  it('says when the phase-entered week would not survive', () => {
    expect(startDateEffect({ ...base, phaseEnteredWeek: 2, to: '2026-11-16' })).toMatchObject({ phaseWeekLost: true })
    expect(startDateEffect({ ...base, phaseEnteredWeek: 2, to: '2026-11-09' })).toMatchObject({ phaseWeekLost: false })
    expect(startDateEffect({ ...base, to: '2026-11-16' })).toMatchObject({ phaseWeekLost: false })
  })
  it('is null, not a throw, when the stored start is not whole weeks from the picked one', () => {
    expect(startDateEffect({ ...base, from: '2026-11-03', to: '2026-11-09' })).toBeNull()
  })
})
