import { describe, expect, it } from 'vitest'
import { carryOnWords, summaryLead } from './Summary.helpers.ts'

const stamps = (minutes: number) => ({ startedAt: '2026-11-03T14:00:00.000Z', finishedAt: `2026-11-03T14:${String(minutes).padStart(2, '0')}:00.000Z` })

describe('summaryLead', () => {
  it('says no clock span when the minutes are stored: the effort line says them', () => {
    expect(summaryLead({ status: 'finished', ...stamps(45), durationMinutes: 13, maxPainDuring: 2 })).toBe('Finished · max pain 2.')
    expect(summaryLead({ status: 'finished', ...stamps(45), maxPainDuring: 2 })).toBe('Finished · 45 min · max pain 2.')
    expect(summaryLead({ status: 'finished', ...stamps(45), durationMinutes: 13 })).toBe('Finished.')
  })

  it('does the same for a session ended early', () => {
    expect(summaryLead({ status: 'abandoned', ...stamps(20), durationMinutes: 13 })).toBe('Ended early. The sets logged before the end count.')
    expect(summaryLead({ status: 'abandoned', ...stamps(20) })).toBe('Ended early · 20 min. The sets logged before the end count.')
  })
})

describe('carryOnWords', () => {
  it('counts the sets kept, and names the next session only in full mode', () => {
    expect(carryOnWords('full', 1)).toContain('its 1 set kept')
    expect(carryOnWords('full', 14)).toContain('its 14 sets kept')
    expect(carryOnWords('full', 14)).toContain('next session')
    expect(carryOnWords('tester', 14)).not.toContain('next session')
  })
})
