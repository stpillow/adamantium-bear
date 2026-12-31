import { describe, expect, it } from 'vitest'
import type { Draft } from '../rules/prefill.ts'
import type { SetLog } from '../schema/index.ts'
import { stopAfterEdit, stopDraft } from './SessionRunner.helpers.ts'

const draft: Draft = { load: 90, count: 12, rpe: 7, pain: 2 }
const set: SetLog = { id: 's1', workoutId: 'w1', slotId: 'p1a-1', exerciseId: 'leg-press', setNumber: 1, side: 'both', load: 90, loadUnit: 'lb', reps: 0, stopped: true, stopReason: 'time' }

describe('stopDraft', () => {
  it('at 0 keeps pain and load and drops the RPE', () => {
    expect(stopDraft(draft, 0)).toEqual({ load: 90, count: 0, rpe: null, pain: 2 })
    expect(stopDraft(draft, 5)).toEqual({ load: 90, count: 5, rpe: 7, pain: 2 })
  })
})

describe('stopAfterEdit', () => {
  it('keeps, changes or lifts the stop', () => {
    expect(stopAfterEdit(set, undefined)).toBe('time')
    expect(stopAfterEdit(set, 'form')).toBe('form')
    expect(stopAfterEdit(set, null)).toBeUndefined()
  })

  it('keeps an unstopped set unstopped, and a stop with no reason as other', () => {
    expect(stopAfterEdit({ ...set, stopped: false }, undefined)).toBeUndefined()
    const { stopReason: _r, ...bare } = set
    void _r
    expect(stopAfterEdit(bare, undefined)).toBe('other')
  })
})
