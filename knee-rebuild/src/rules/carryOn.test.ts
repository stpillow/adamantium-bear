import { describe, expect, it } from 'vitest'
import { mayCarryOn } from './carryOn.ts'

const today = '2026-11-03'
const may = (patch: Partial<Parameters<typeof mayCarryOn>[0]['workout']> = {}, stopped = false) =>
  mayCarryOn({ workout: { date: today, phase: 1, status: 'finished', ...patch }, today, currentPhase: 1, stopped })

describe('mayCarryOn', () => {
  it('allows today’s finished or ended session of the current phase', () => {
    expect(may()).toBe(true)
    expect(may({ status: 'abandoned' })).toBe(true)
  })

  it('refuses an earlier day, a late entry included, and an earlier phase', () => {
    expect(may({ date: '2026-11-02' })).toBe(false)
    expect(may({ date: '2026-10-20' })).toBe(false)
    expect(mayCarryOn({ workout: { date: today, phase: 1, status: 'finished' }, today, currentPhase: 2, stopped: false })).toBe(false)
  })

  it('refuses a session that isn’t over, and any while the red-flag state is on', () => {
    expect(may({ status: 'in-progress' })).toBe(false)
    expect(may({ status: 'planned' })).toBe(false)
    expect(may({}, true)).toBe(false)
  })
})
