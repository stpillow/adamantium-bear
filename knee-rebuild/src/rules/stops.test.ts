import { describe, expect, it } from 'vitest'
import { nothingDone } from './stops.ts'

describe('nothingDone', () => {
  it('is a stopped set of 0 reps or seconds', () => {
    expect(nothingDone({ stopped: true, reps: 0 })).toBe(true)
    expect(nothingDone({ stopped: true, seconds: 0 })).toBe(true)
  })

  it('is not a set with work, an unstopped 0, or a set with neither count', () => {
    expect(nothingDone({ stopped: true, reps: 3 })).toBe(false)
    expect(nothingDone({ stopped: false, reps: 0 })).toBe(false)
    expect(nothingDone({ stopped: true })).toBe(false)
  })
})
