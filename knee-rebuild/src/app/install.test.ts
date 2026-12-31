import { describe, expect, it } from 'vitest'
import { inIosBrowser } from './install.ts'

describe('an iPhone or iPad page open in a browser rather than from its icon', () => {
  it('is one where iOS says it is not standalone', () => {
    expect(inIosBrowser({ standalone: false, displayStandalone: false })).toBe(true)
  })
  it('is not one opened from the icon, nor a phone that doesn’t say (desktop, Android)', () => {
    expect(inIosBrowser({ standalone: true, displayStandalone: false })).toBe(false)
    expect(inIosBrowser({ standalone: false, displayStandalone: true })).toBe(false)
    expect(inIosBrowser({ standalone: undefined, displayStandalone: false })).toBe(false)
  })
  it('is false, without throwing, where there is no browser', () => {
    expect(inIosBrowser()).toBe(false)
  })
})
