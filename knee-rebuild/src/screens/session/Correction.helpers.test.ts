import { describe, expect, it } from 'vitest'
import { program } from '../../program/program.ts'
import { sessionReading } from '../../rules/reading.ts'
import type { SetLog } from '../../schema/index.ts'
import { draftFromSet } from '../SessionRunner.helpers.ts'
import { correctedSet, correctionChange, correctionGroups, correctionSavedWords, liftWords, maxPainAfter } from './Correction.helpers.ts'

function set(setNumber: number, extra: Partial<SetLog> = {}): SetLog {
  return { id: `s${setNumber}`, workoutId: 'w1', slotId: 'p1a-1', exerciseId: 'leg-press', setNumber, side: 'both', load: 8, loadUnit: 'plate', reps: 12, stopped: false, ...extra }
}

const atSeven = [1, 2, 3].map((n) => set(n, { painDuring: 7 }))
const template = (id: string) => {
  const found = program.templates.find((t) => t.id === id)
  if (!found) throw new Error(id)
  return found
}

function change(original: SetLog, sets: SetLog[], patch: Partial<ReturnType<typeof draftFromSet>>, painPerSet = false, stop: SetLog['stopReason'] | null = null) {
  return correctionChange({ original, sets, draft: { ...draftFromSet(original), ...patch }, stop: stop ?? null, painPerSet })
}

describe('correctedSet', () => {
  const original = set(2, { painDuring: 7, rpe: 7, rackCapped: true, stage: 1, loggedAt: '2026-11-03T14:00:00.000Z', stopped: true, stopReason: 'form' })

  it('keeps the id, time stamp, rack cap, stage and set number', () => {
    const out = correctedSet(original, { ...draftFromSet(original), pain: 1 }, 'form')
    expect(out).toMatchObject({ id: 's2', loggedAt: original.loggedAt, rackCapped: true, stage: 1, setNumber: 2, painDuring: 1, stopped: true, stopReason: 'form' })
  })

  it('writes the count to the field the set used', () => {
    const { reps: _r, ...timed } = set(1, { seconds: 30 })
    void _r
    const out = correctedSet(timed, { ...draftFromSet(timed), count: 45 }, null)
    expect(out.seconds).toBe(45)
    expect(out).not.toHaveProperty('reps')
  })

  it('drops an unset RPE and a lifted stop', () => {
    const out = correctedSet(original, { ...draftFromSet(original), rpe: null, load: -5 }, null)
    expect(out).not.toHaveProperty('rpe')
    expect(out).not.toHaveProperty('stopReason')
    expect(out.stopped).toBe(false)
    expect(out.load).toBe(0)
  })
})

describe('correctionChange', () => {
  const second = atSeven[1] as SetLog

  it('rated once per exercise, a pain change goes on every set', () => {
    const { put, remove } = change(second, atSeven, { pain: 1 })
    expect(put.map((s) => s.painDuring)).toEqual([1, 1, 1])
    expect(remove).toEqual([])
  })

  it('per set, only the one set', () => {
    expect(change(second, atSeven, { pain: 1 }, true).put).toHaveLength(1)
  })

  it('never flattens a climb', () => {
    const climb = [set(1, { painDuring: 1 }), set(2, { painDuring: 4 }), set(3, { painDuring: 4 })]
    expect(change(climb[1] as SetLog, climb, { pain: 2 }).put).toHaveLength(1)
  })

  it('changing only the load changes one set', () => {
    expect(change(second, atSeven, { load: 9 }).put).toHaveLength(1)
  })

  it('lifting a stop with nothing done removes the set; with work done it stays', () => {
    const stopped = set(2, { reps: 0, stopped: true, stopReason: 'time' })
    expect(change(stopped, [set(1), stopped], { count: 0 })).toEqual({ put: [], remove: ['s2'] })
    const lifted = change(stopped, [set(1), stopped], { count: 8 })
    expect(lifted.remove).toEqual([])
    expect(lifted.put).toHaveLength(1)
    expect(lifted.put[0]?.stopped).toBe(false)
  })

  it('turns a back-off reading clean when the pain is corrected', () => {
    expect(sessionReading(atSeven).result).toBe('back-off')
    expect(sessionReading(change(second, atSeven, { pain: 1 }).put).result).toBe('clean')
  })

  it('and back the other way', () => {
    const clean = [1, 2, 3].map((n) => set(n, { painDuring: 1 }))
    expect(sessionReading(change(clean[0] as SetLog, clean, { pain: 6 }).put).result).toBe('back-off')
  })
})

describe('maxPainAfter', () => {
  const max = (n: number) => [set(1, { painDuring: n })]
  it('follows the log unless a higher number was typed at Finish', () => {
    expect(maxPainAfter(7, max(7), max(1))).toBe(1)
    expect(maxPainAfter(8, max(7), max(1))).toBe(8)
    expect(maxPainAfter(2, max(2), max(6))).toBe(6)
    expect(maxPainAfter(undefined, max(2), max(6))).toBeUndefined()
    expect(maxPainAfter(3, max(3), [set(1)])).toBe(3)
  })
})

describe('correctionGroups', () => {
  it('lists the injured side first on a one-sided slot', () => {
    const sets = [set(1, { id: 'l', slotId: 'p1c-1', exerciseId: 'step-up', side: 'left' }), set(1, { id: 'r', slotId: 'p1c-1', exerciseId: 'step-up', side: 'right' })]
    const groups = correctionGroups(template('p1-c'), sets, 'right')
    expect(groups).toHaveLength(1)
    expect(groups[0]?.rows.map((r) => r.words.split(' · ').slice(0, 3).join(' · '))).toEqual([expect.stringMatching(/^Set 1 · Right · injured/), expect.stringMatching(/^Set 1 · Left/)])
  })

  it('keeps sets whose slot is no longer on the session', () => {
    const groups = correctionGroups(template('p1-a'), [set(1), set(1, { id: 'x', slotId: 'gone', exerciseId: 'leg-extension' })], 'right')
    expect(groups.map((g) => [g.label, g.rows.length])).toEqual([
      ['1', 1],
      ['', 1],
    ])
    expect(groups[1]?.rows[0]?.slot).toBeNull()
  })
})

describe('the words', () => {
  it('says nothing of the engine to a tester', () => {
    expect(correctionSavedWords('tester')).not.toMatch(/reading|hold|clean|prescri/i)
  })

  it('offers to remove a stop that has nothing done', () => {
    expect(liftWords(0)).toBe('Not a stop: remove this set')
    expect(liftWords(3)).toBe('Not a stop: keep this set')
  })
})
