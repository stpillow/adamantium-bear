import { describe, expect, it } from 'vitest'
import { PROGRAM } from '../app/session.ts'
import { EXTRA_PREFIX } from './extensions.ts'
import { setUnit, slotsById } from './setUnit.ts'

const slots = slotsById(PROGRAM.templates)
const exercise = (id: string) => {
  const found = PROGRAM.exercises.find((e) => e.id === id)
  if (!found) throw new Error(`no exercise ${id}`)
  return found
}

describe('setUnit: an earlier set is counted in the unit of the slot it ran on', () => {
  it('finds every program slot, each id once', () => {
    const all = PROGRAM.templates.flatMap((t) => t.slots)
    expect(slots.size).toBe(all.length)
    expect(slots.size).toBeGreaterThan(100)
  })

  it('reads the slot’s unit: yards on the carry, minutes on the elliptical, steps on the band walk’s own slot', () => {
    expect(setUnit({ slotId: 'p1c-7' }, exercise('farmers-carry'), slots)).toBe('yards')
    expect(setUnit({ slotId: 'p1a-9' }, exercise('elliptical-easy'), slots)).toBe('minutes')
    expect(setUnit({ slotId: 'p2c-8a' }, exercise('lateral-band-walk'), slots)).toBe('steps')
  })

  it('the same exercise is reps where it stands in on a slot counted in reps', () => {
    const abductor = PROGRAM.templates.flatMap((t) => t.slots).find((s) => s.repUnit === 'reps' && s.substitutionIds.includes('lateral-band-walk'))
    expect(abductor).toBeDefined()
    expect(setUnit({ slotId: abductor?.id ?? '' }, exercise('lateral-band-walk'), slots)).toBe('reps')
  })

  it('a set that stores seconds is seconds, whatever its slot says', () => {
    expect(setUnit({ slotId: 'p1c-7', seconds: 30 }, exercise('farmers-carry'), slots)).toBe('seconds')
    expect(setUnit({ slotId: 'nowhere', seconds: 30 }, null, slots)).toBe('seconds')
  })

  it('a set that stores reps on a slot counted in seconds is reps', () => {
    expect(slots.get('p1b-7')?.repUnit).toBe('seconds')
    expect(setUnit({ slotId: 'p1b-7' }, exercise('side-plank'), slots)).toBe('reps')
  })

  it('an extra-time slot reads the program slot it was borrowed from', () => {
    expect(setUnit({ slotId: `${EXTRA_PREFIX}p1c-7` }, exercise('farmers-carry'), slots)).toBe('yards')
    expect(setUnit({ slotId: `${EXTRA_PREFIX}p2c-8a` }, exercise('lateral-band-walk'), slots)).toBe('steps')
  })

  it('a slot that isn’t program.md’s is reps: an added exercise, an accessory taken for extra time, a slot no longer in the seed', () => {
    expect(setUnit({ slotId: 'added-1' }, exercise('leg-press-45'), slots)).toBe('reps')
    expect(setUnit({ slotId: `${EXTRA_PREFIX}face-pull` }, null, slots)).toBe('reps')
    expect(setUnit({ slotId: 'gone-9' }, null, slots)).toBe('reps')
  })

  it('with no exercise known it is the slot as written', () => {
    expect(setUnit({ slotId: 'p1c-7' }, null, slots)).toBe('yards')
  })
})
