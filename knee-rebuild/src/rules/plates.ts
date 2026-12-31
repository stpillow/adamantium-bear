import type { LoadType, LoadUnit } from '../schema/index.ts'

/*
 * Plate math (Batch G; feature-plan candidate 6; PROGRAM-QUESTIONS 241). A plate-loaded lift logs the
 * total on the bar or sled, both sides together, the Smith bar itself left out (program.md: "ignore
 * it and track plates"). This says which plates go on each side, so the halving and the stacking
 * aren't done in the head between sets.
 *
 * DISPLAY ONLY. Arithmetic on the number already in the load field. It reads no log and no
 * prescription, changes neither, and is never stored.
 *
 * The plates are the set every plate tree carries: 45, 25, 10, 5 and 2.5 lb. 35s are left out on
 * purpose: plenty of clubs don't stock them, and a breakdown that never asks for one can always be
 * loaded (with 35s on hand, 35 + 25 is one plate fewer than 45 + 10 + 5; that is all it costs).
 */

/** The plates a side is built from, in lb, heaviest first. */
export const PLATES_LB: readonly number[] = [45, 25, 10, 5, 2.5]

/** Whether a load on this exercise is plates on a bar or a sled, split over two sides. */
export function plateLoaded(exercise: { loadType: LoadType; loadUnit: LoadUnit }): boolean {
  return (exercise.loadType === 'smith-plates' || exercise.loadType === 'plates') && exercise.loadUnit === 'lb'
}

export interface PlateSplit {
  /** Half the total: what one side carries. */
  perSide: number
  /** One side's plates, heaviest first: the fewest that make `perSide`, or as near under it as these plates get. */
  plates: number[]
  /** What one side is still short, in lb, when these plates can't make the half exactly; 0 when they can. */
  short: number
}

// Halves of 2.5 lb plates are tenths of a pound at worst, so everything is counted in tenths to stay in whole numbers.
const TENTHS = 10
const tenths = (lb: number) => Math.round(lb * TENTHS)

/**
 * One side's plates for a total load. Null for a load that is no load to split: negative or not a
 * number. A total of 0 is the empty bar or sled: no plates, nothing short. The fewest plates that
 * make the half, and of two equally short stacks the one with the heavier plates (45 + 5, not
 * 25 + 25). A half these plates can't make (93 lb is 46.5 a side) gets the nearest stack under it
 * and says how much a side is left over, never a rounded-up stack heavier than what was typed.
 */
export function plateSplit(total: number, plates: readonly number[] = PLATES_LB): PlateSplit | null {
  if (!Number.isFinite(total) || total < 0) return null
  const perSide = total / 2
  const sizes = [...new Set(plates.filter((p) => Number.isFinite(p) && p > 0).map(tenths))].filter((p) => p > 0).sort((a, b) => b - a)
  const target = Math.floor(perSide * TENTHS + 1e-9)
  // fewest[a]: the fewest plates that sum to exactly `a` tenths, or Infinity; via[a]: the heaviest plate that starts such a stack.
  const fewest: number[] = Array.from({ length: target + 1 }, () => Number.POSITIVE_INFINITY)
  const via: number[] = Array.from({ length: target + 1 }, () => 0)
  fewest[0] = 0
  for (let amount = 1; amount <= target; amount++) {
    for (const size of sizes) {
      if (size > amount) continue
      const rest = fewest[amount - size] ?? Number.POSITIVE_INFINITY
      // Sizes run heaviest first and only a strictly smaller count replaces, so ties keep the heavier plate.
      if (rest + 1 < (fewest[amount] ?? Number.POSITIVE_INFINITY)) {
        fewest[amount] = rest + 1
        via[amount] = size
      }
    }
  }
  let made = target
  while (made > 0 && !Number.isFinite(fewest[made] ?? Number.POSITIVE_INFINITY)) made--
  const stack: number[] = []
  for (let amount = made; amount > 0; ) {
    const size = via[amount] ?? 0
    if (size <= 0) break
    stack.push(size / TENTHS)
    amount -= size
  }
  return { perSide, plates: stack.sort((a, b) => b - a), short: Math.round((perSide - made / TENTHS) * 1000) / 1000 }
}
