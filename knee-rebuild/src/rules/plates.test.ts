import { describe, expect, it } from 'vitest'
import { PLATES_LB, plateLoaded, plateSplit } from './plates.ts'

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)

/** The fewest plates that make `amount` exactly, by trying every stack up to `limit` plates: the slow answer the rule is checked against. */
function fewestBySearch(amount: number, plates: readonly number[], limit = 8): number | null {
  let frontier = new Set([0])
  for (let count = 0; count <= limit; count++) {
    if (frontier.has(Math.round(amount * 10))) return count
    const next = new Set<number>()
    for (const made of frontier) for (const p of plates) if (made + Math.round(p * 10) <= Math.round(amount * 10)) next.add(made + Math.round(p * 10))
    frontier = next
  }
  return null
}

describe('plateLoaded', () => {
  it('is the Smith and the plate-loaded sled, in pounds', () => {
    expect(plateLoaded({ loadType: 'smith-plates', loadUnit: 'lb' })).toBe(true)
    expect(plateLoaded({ loadType: 'plates', loadUnit: 'lb' })).toBe(true)
  })
  it('is nothing else: dumbbells, a stack, bodyweight, a step', () => {
    expect(plateLoaded({ loadType: 'dumbbell-each', loadUnit: 'lb' })).toBe(false)
    expect(plateLoaded({ loadType: 'dumbbell-single', loadUnit: 'lb' })).toBe(false)
    expect(plateLoaded({ loadType: 'stack', loadUnit: 'lb' })).toBe(false)
    expect(plateLoaded({ loadType: 'stack', loadUnit: 'plate' })).toBe(false)
    expect(plateLoaded({ loadType: 'bodyweight', loadUnit: 'none' })).toBe(false)
    expect(plateLoaded({ loadType: 'step-height', loadUnit: 'in' })).toBe(false)
  })
})

describe('plateSplit', () => {
  it('halves the total and stacks one side, heaviest first', () => {
    expect(plateSplit(90)).toEqual({ perSide: 45, plates: [45], short: 0 })
    expect(plateSplit(160)).toEqual({ perSide: 80, plates: [45, 25, 10], short: 0 })
    expect(plateSplit(230)).toEqual({ perSide: 115, plates: [45, 45, 25], short: 0 })
    expect(plateSplit(20)).toEqual({ perSide: 10, plates: [10], short: 0 })
    expect(plateSplit(10)).toEqual({ perSide: 5, plates: [5], short: 0 })
    expect(plateSplit(5)).toEqual({ perSide: 2.5, plates: [2.5], short: 0 })
  })

  it('the empty bar or sled is no plates and nothing short', () => {
    expect(plateSplit(0)).toEqual({ perSide: 0, plates: [], short: 0 })
  })

  it('of two equally short stacks, keeps the heavier plates', () => {
    // 50 a side: 45 + 5 and 25 + 25 are both two plates.
    expect(plateSplit(100)?.plates).toEqual([45, 5])
  })

  it('never asks for a 35', () => {
    for (let total = 0; total <= 600; total += 5) expect(plateSplit(total)?.plates, `${total} lb`).not.toContain(35)
    // 60 a side would be 35 + 25 with them; without, it is three plates.
    expect(plateSplit(120)?.plates).toEqual([45, 10, 5])
  })

  it('every Smith step from the empty bar to 500 lb is made exactly, with the fewest plates', () => {
    for (let total = 0; total <= 500; total += 10) {
      const split = plateSplit(total)
      expect(split, `${total} lb`).not.toBeNull()
      if (!split) continue
      expect(sum(split.plates), `${total} lb`).toBe(total / 2)
      expect(split.short, `${total} lb`).toBe(0)
      expect(split.plates, `${total} lb`).toEqual([...split.plates].sort((a, b) => b - a))
      expect(split.plates.length, `${total} lb`).toBe(fewestBySearch(total / 2, PLATES_LB))
    }
  })

  it('a half the plates can’t make gets the nearest stack under it and says what is left', () => {
    // 93 lb is 46.5 a side: 45, and 1.5 lb a side nothing makes.
    expect(plateSplit(93)).toEqual({ perSide: 46.5, plates: [45], short: 1.5 })
    // 1 lb is half a pound a side: no plate at all.
    expect(plateSplit(1)).toEqual({ perSide: 0.5, plates: [], short: 0.5 })
    // 95 lb is 47.5 a side, which a 2.5 makes.
    expect(plateSplit(95)).toEqual({ perSide: 47.5, plates: [45, 2.5], short: 0 })
  })

  it('never stacks more than the half that was typed', () => {
    for (let total = 0; total <= 300; total += 1) {
      const split = plateSplit(total)
      if (!split) throw new Error(`no split for ${total}`)
      expect(sum(split.plates), `${total} lb`).toBeLessThanOrEqual(total / 2)
      expect(sum(split.plates) + split.short, `${total} lb`).toBeCloseTo(total / 2, 6)
      expect(split.short, `${total} lb`).toBeLessThan(2.5)
    }
  })

  it('takes another plate set', () => {
    expect(plateSplit(120, [45, 35, 25, 10, 5, 2.5])?.plates).toEqual([35, 25])
    // With only 45s, 60 a side is one 45 and 15 short.
    expect(plateSplit(120, [45])).toEqual({ perSide: 60, plates: [45], short: 15 })
    expect(plateSplit(120, [])).toEqual({ perSide: 60, plates: [], short: 60 })
  })

  it('is null for a load that is no load', () => {
    expect(plateSplit(-10)).toBeNull()
    expect(plateSplit(Number.NaN)).toBeNull()
    expect(plateSplit(Number.POSITIVE_INFINITY)).toBeNull()
  })
})
