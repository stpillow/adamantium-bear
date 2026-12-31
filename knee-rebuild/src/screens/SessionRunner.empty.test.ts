import { describe, expect, it } from 'vitest'
import { exerciseById } from '../program/program.ts'
import type { Prescription } from '../rules/prescription.ts'
import { emptyWords, loadBlocked, type CardModel } from './SessionRunner.helpers.ts'

describe('emptyWords', () => {
  it('names the bar or the sled', () => {
    expect(emptyWords(exerciseById('smith-box-squat'))).toEqual({ ask: 'Empty bar: no plates on it', said: '✓ Empty bar, 0 lb of plates' })
    expect(emptyWords(exerciseById('leg-press-45'))).toEqual({ ask: 'Empty sled: no plates on it', said: '✓ Empty sled, 0 lb of plates' })
  })
})

describe('loadBlocked on an empty Smith bar', () => {
  const prescription: Prescription = { exerciseId: 'smith-box-squat', side: 'both', sets: 3, load: null, loadUnit: 'lb', repsTarget: 10, repUnit: 'reps', basis: 'first', note: '' }
  const model = { exercise: exerciseById('smith-box-squat'), prescription } as CardModel

  it('blocks a 0 until the bar is said to be empty, in both modes', () => {
    for (const mode of ['full', 'tester'] as const) {
      expect(loadBlocked(mode, model, { load: 0 }), mode).toBe(true)
      expect(loadBlocked(mode, model, { load: 0 }, true), mode).toBe(false)
    }
  })
})
