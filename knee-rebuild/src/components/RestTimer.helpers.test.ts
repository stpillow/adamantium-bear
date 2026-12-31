import { describe, expect, it } from 'vitest'
import { restWords } from './RestTimer.helpers.ts'

const at = (seconds: number) => restWords(1_000_000, 60, 1_000_000 + seconds * 1000)

describe('restWords', () => {
  it('counts down', () => {
    expect(at(0)).toEqual({ clock: '1:00', word: 'rest', button: 'Skip rest', over: false })
    expect(at(15).clock).toBe('0:45')
    expect(at(59.9).clock).toBe('0:01')
  })

  it('says Go at zero and then how far past it is', () => {
    expect(at(60)).toEqual({ clock: 'Go', word: 'rest is up', button: 'Hide', over: true })
    expect(at(100).word).toBe('rest is up · 0:40 over')
    expect(at(160).word).toBe('rest is up · 1:40 over')
  })

  it('reads a clock moved back as just started', () => {
    expect(at(-30).clock).toBe('1:00')
  })
})
