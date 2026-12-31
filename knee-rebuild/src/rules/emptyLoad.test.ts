import { describe, expect, it } from 'vitest'
import { exerciseById, program } from '../program/program.ts'
import { emptyAnswered, takesEmpty } from './emptyLoad.ts'

describe('takesEmpty', () => {
  it('is the plate-loaded lifts: the four Smith lifts and the 45° press', () => {
    for (const id of ['smith-box-squat', 'smith-rdl', 'smith-hip-thrust', 'smith-bench-press', 'leg-press-45']) expect(takesEmpty(exerciseById(id)), id).toBe(true)
    for (const id of ['leg-press', 'goblet-squat-bench', 'step-up']) expect(takesEmpty(exerciseById(id)), id).toBe(false)
  })

  it('is exactly loadType smith-plates or plates over the catalog', () => {
    for (const e of program.exercises) expect(takesEmpty(e), e.id).toBe(e.loadType === 'smith-plates' || e.loadType === 'plates')
  })
})

describe('emptyAnswered', () => {
  const smith = exerciseById('smith-box-squat')
  const earlier = (exerciseId: string, load: number) => [{ exerciseId, load }]

  it('takes a tap on a plate-loaded lift only', () => {
    expect(emptyAnswered(smith, [], true)).toBe(true)
    expect(emptyAnswered(exerciseById('leg-press'), [], true)).toBe(false)
    expect(emptyAnswered(smith, [], false)).toBe(false)
  })

  it('carries over from an empty set of this exercise in the slot, and from nothing else', () => {
    expect(emptyAnswered(smith, earlier(smith.id, 0), false)).toBe(true)
    expect(emptyAnswered(smith, earlier('smith-rdl', 0), false)).toBe(false)
    expect(emptyAnswered(smith, earlier(smith.id, 90), false)).toBe(false)
  })
})
