import { describe, expect, it } from 'vitest'
import { shareFailure } from '../screens/Settings.helpers.ts'
import { asShareError } from './shareFile.ts'

describe('asShareError', () => {
  it('a sheet closed by hand reads as closed, so the export is not recorded as gone', () => {
    expect(shareFailure(asShareError(new Error('Share canceled')))).toBe('closed')
    expect(shareFailure(asShareError({ message: 'Share canceled' }))).toBe('closed')
  })
  it('anything else stays a failure', () => {
    expect(shareFailure(asShareError(new Error('Error sharing item')))).toBe('failed')
    expect(shareFailure(asShareError(null))).toBe('failed')
  })
})
