import { describe, expect, it } from 'vitest'
import { SWAP_KEY_PREFIX } from '../db/repo.ts'
import { program } from '../program/program.ts'
import type { Gate } from '../schema/index.ts'
import { GATE_DRAFT_PREFIX, clearGateDrafts, dropOtherGateDrafts, emptyGateDrafts, readGateDrafts, writeGateDrafts, type GateDrafts } from './Gates.drafts.ts'
import { SAVED_BLOCKER, formBlocker, type SymmetryForm } from './Gates.helpers.ts'

const TODAY = '2026-11-22'

function gateNumber(n: number): Gate {
  const gate = program.gates.find((g) => g.number === n)
  if (!gate) throw new Error(`no gate ${n} in the seed`)
  return gate
}
const gate1 = gateNumber(1)
const gate3 = gateNumber(3)

const fakeStore = () => {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}

const HOP = 'g3-triple-hop'
const state = (over: Partial<GateDrafts>): GateDrafts => ({ ...emptyGateDrafts(), ...over })
const KEY3 = `${GATE_DRAFT_PREFIX}${TODAY}:3`

describe('gate test drafts kept on the phone until they are saved', () => {
  it('lives under the runner prefix Reset and an import clear', () => {
    expect(GATE_DRAFT_PREFIX.startsWith(SWAP_KEY_PREFIX)).toBe(true)
  })

  it('round-trips five of six triple-hop trials and the note', () => {
    const store = fakeStore()
    const written = state({ forms: { [HOP]: { injured: [150, 155, 0], other: [170, 168, null] } }, notes: { [HOP]: 'landed soft' } })
    writeGateDrafts(store, TODAY, gate3, written)
    const read = readGateDrafts(store, TODAY, gate3)
    expect(read).toEqual(written)
    expect(read.forms[HOP]?.injured[2]).toBe(0)
    expect(read.forms[HOP]?.other[2]).toBeNull()
  })

  it('an item just saved leaves nothing; one changed after a save keeps what was last saved', () => {
    const store = fakeStore()
    const saved: SymmetryForm = { injured: [56, null, null], other: [62, null, null] }
    writeGateDrafts(store, TODAY, gate3, state({ forms: { [HOP]: saved }, lastSaved: { [HOP]: saved }, notes: { [HOP]: '  ' } }))
    expect(store.getItem(KEY3)).toBeNull()
    expect(store.length).toBe(0)

    const changed: SymmetryForm = { injured: [56, null, null], other: [62, 63, null] }
    writeGateDrafts(store, TODAY, gate3, state({ forms: { [HOP]: changed }, lastSaved: { [HOP]: saved } }))
    const read = readGateDrafts(store, TODAY, gate3)
    expect(read.forms[HOP]).toEqual(changed)
    expect(read.lastSaved[HOP]).toEqual(saved)
  })

  it('a note typed on a just-saved form is kept, and Save still waits', () => {
    const store = fakeStore()
    const saved: SymmetryForm = { injured: [56, null, null], other: [62, null, null] }
    writeGateDrafts(store, TODAY, gate3, state({ forms: { [HOP]: saved }, lastSaved: { [HOP]: saved }, notes: { [HOP]: 'stiff' } }))
    const read = readGateDrafts(store, TODAY, gate3)
    expect(read.notes[HOP]).toBe('stiff')
    const form = read.forms[HOP]
    if (!form) throw new Error('no form')
    expect(formBlocker(form, 3, read.lastSaved[HOP] ?? null)).toBe(SAVED_BLOCKER)
  })

  it('a note with no form is kept on its own', () => {
    const store = fakeStore()
    writeGateDrafts(store, TODAY, gate3, state({ notes: { [HOP]: 'wobbly' } }))
    expect(readGateDrafts(store, TODAY, gate3)).toEqual(state({ notes: { [HOP]: 'wobbly' } }))
  })

  it('reads defensively', () => {
    const store = fakeStore()
    for (const raw of ['not json', '[1,2]', '"x"', 'null']) {
      store.setItem(KEY3, raw)
      expect(readGateDrafts(store, TODAY, gate3), raw).toEqual(emptyGateDrafts())
    }
    store.setItem(
      KEY3,
      JSON.stringify({
        'no-such-item': { form: { injured: [1], other: [1] }, lastSaved: null, note: 'x' },
        'g3-trust': { form: { injured: [1], other: [1] }, lastSaved: null, note: 'x' },
        'g3-single-hop': { form: { injured: [56, 57], other: [62, 63] }, lastSaved: null, note: 7 },
        [HOP]: { form: { injured: ['x', -1, 601], other: [600, 0, null] }, lastSaved: null, note: 7 },
        'g3-six-meter-timed-hop': { form: { injured: [61, 2.1, 60], other: [null, null, null] }, lastSaved: null, note: '' },
      }),
    )
    const read = readGateDrafts(store, TODAY, gate3)
    expect(read.forms).toEqual({
      [HOP]: { injured: [null, null, null], other: [600, 0, null] },
      'g3-six-meter-timed-hop': { injured: [null, 2.1, 60], other: [null, null, null] },
    })
    expect(read.notes).toEqual({})
    expect(read.lastSaved).toEqual({})
  })

  it('keeps gates and days apart', () => {
    const store = fakeStore()
    const press = gate1.items.find((i) => i.evaluator === 'symmetry')
    if (!press) throw new Error('no press')
    writeGateDrafts(store, TODAY, gate1, state({ forms: { [press.id]: { injured: [50], other: [null] } } }))
    writeGateDrafts(store, TODAY, gate3, state({ notes: { [HOP]: 'today' } }))
    writeGateDrafts(store, '2026-11-21', gate3, state({ notes: { [HOP]: 'yesterday' } }))
    expect(readGateDrafts(store, TODAY, gate1).notes).toEqual({})
    expect(readGateDrafts(store, TODAY, gate3).forms).toEqual({})
    store.setItem('knee-rebuild:swaps:other', 'x')

    dropOtherGateDrafts(store, TODAY)
    expect(readGateDrafts(store, '2026-11-21', gate3)).toEqual(emptyGateDrafts())
    expect(readGateDrafts(store, TODAY, gate3).notes[HOP]).toBe('today')
    expect(readGateDrafts(store, TODAY, gate1).forms[press.id]).toEqual({ injured: [50], other: [null] })

    clearGateDrafts(store)
    expect(store.length).toBe(1)
    expect(store.getItem('knee-rebuild:swaps:other')).toBe('x')
  })

  it('a store that throws reads as empty and writes nothing', () => {
    const no = (): never => {
      throw new Error('private browsing')
    }
    const store = {
      get length(): number {
        return no()
      },
      key: no,
      getItem: no,
      setItem: no,
      removeItem: no,
    }
    expect(readGateDrafts(store, TODAY, gate3)).toEqual(emptyGateDrafts())
    expect(() => writeGateDrafts(store, TODAY, gate3, state({ notes: { [HOP]: 'x' } }))).not.toThrow()
    expect(() => dropOtherGateDrafts(store, TODAY)).not.toThrow()
    expect(() => clearGateDrafts(store)).not.toThrow()
  })

  it('no gate reads as empty', () => {
    expect(readGateDrafts(fakeStore(), TODAY, null)).toEqual(emptyGateDrafts())
  })
})
