import { describe, expect, it } from 'vitest'
import raw from '../../data/evidence.json'
import { program } from '../program/program.ts'
import { Pattern } from '../schema/enums.ts'
import { critiquesFor, entriesForPattern, entriesForPhase, entriesForRule, getEvidence, parseEvidence, rationaleFor, sortEntries, studiesFor } from './evidence.ts'

const loaded = getEvidence()
const evidence = loaded.kind === 'ok' ? loaded.evidence : null
if (evidence === null) throw new Error('data/evidence.json didn’t parse')

describe('the evidence list, loaded', () => {
  it('parses once, lazily, and hands back the same object', () => {
    expect(loaded.kind).toBe('ok')
    expect(getEvidence()).toBe(loaded)
  })

  it('a broken list is an error in words, never a throw', () => {
    const broken = parseEvidence({ ...raw, entries: [] })
    expect(broken.kind).toBe('error')
    expect(broken.kind === 'error' ? broken.error : '').toMatch(/entries/)
    expect(parseEvidence(null).kind).toBe('error')
  })
})

describe('lookups', () => {
  it('by phase: phase 4 includes the merged Grindem entry; every phase has some', () => {
    expect(entriesForPhase(evidence, 4).map((e) => e.id)).toContain('grindem-2016-delaware-oslo')
    for (const n of [1, 2, 3, 4]) expect(entriesForPhase(evidence, n).length, `phase ${n}`).toBeGreaterThan(0)
    expect(entriesForPhase(evidence, 1).map((e) => e.id)).toEqual([
      'cuyul-vasquez-2022-cross-education-acl',
      'valdes-2026-cross-education-clinical',
      'svantesson-2024-mcl-nonoperative',
      'van-melick-2016-acl-practice-guideline',
      'eitzen-2010-progressive-5-week',
    ])
  })

  it('by pattern and by rule', () => {
    expect(entriesForPattern(evidence, 'hamstring').map((e) => e.id)).toContain('impellizzeri-2021-nordic-reappraisal')
    expect(entriesForPattern(evidence, 'hamstring').map((e) => e.id)).toContain('van-dyk-2019-nordic-hamstring')
    expect(entriesForPattern(evidence, 'single-leg').map((e) => e.id)).toContain('clark-2019-sl-leg-press-reliability')
    expect(entriesForPattern(evidence, 'push').map((e) => e.id)).toEqual(['mccrary-2015-upper-body-warm-up', 'spiering-2021-minimal-dose', 'acsm-2009-progression-models'])
    expect(entriesForRule(evidence, 'deload').map((e) => e.id)).toEqual(['pancar-2026-deload-within-subject', 'coleman-2024-deload-rct', 'bell-2023-deload-delphi', 'spiering-2021-minimal-dose'])
  })

  it('every movement pattern now has at least one study (the completed hand-off, PROGRAM-QUESTIONS 202)', () => {
    for (const p of Pattern.options) expect(entriesForPattern(evidence, p).length, p).toBeGreaterThan(0)
  })

  it('sorts by grade, best first, then newest, then id', () => {
    const order = sortEntries(entriesForPattern(evidence, 'hip')).map((e) => [e.grade, e.year])
    expect(order[0]).toEqual(['moderate', 2019])
    expect(order[1]).toEqual(['very low', 2026])
    for (let i = 1; i < order.length; i++) {
      const rank = (g: unknown) => ['high', 'moderate', 'low', 'very low'].indexOf(String(g))
      expect(rank(order[i]?.[0])).toBeGreaterThanOrEqual(rank(order[i - 1]?.[0]))
    }
  })

  it('a gate item’s rationale, or null where no study is listed', () => {
    const clean = rationaleFor(evidence, 'g1-clean-weeks')
    expect(clean?.entries.map((e) => e.id)).toEqual(['sprague-2021-pain-guided', 'silbernagel-2007-pain-monitoring'])
    expect(clean?.why).toMatch(/pain-monitoring model/)
    expect(rationaleFor(evidence, 'no-such-item')).toBeNull()
    const gateRationales = raw.gateRationales.filter((r) => r.itemId !== 'g1-stance')
    const cited = new Set(gateRationales.flatMap((r) => r.entryIds))
    // Studies cited only by the dropped rationale would show nowhere, so they go too.
    const entries = raw.entries.filter((e) => e.phases.length + e.patterns.length + e.appRules.length > 0 || cited.has(e.id))
    const withoutStance = parseEvidence({ ...raw, entries, gateRationales })
    if (withoutStance.kind !== 'ok') throw new Error(withoutStance.error)
    expect(rationaleFor(withoutStance.evidence, 'g1-stance')).toBeNull()
  })

  it('every gate item in the seed has a rationale, and each names only that item’s own studies', () => {
    const items = program.gates.flatMap((g) => g.items.map((i) => i.id))
    expect(items).toHaveLength(18)
    for (const id of items) expect(rationaleFor(evidence, id), id).not.toBeNull()
    expect(evidence.gateRationales.map((r) => r.itemId).filter((id) => !items.includes(id))).toEqual([])
  })

  it('the ACL-RSI rationale says where 76 comes from, that the app scores a different form, and that other cohorts disagree', () => {
    const r = rationaleFor(evidence, 'g3-acl-rsi')
    expect(r?.why).toMatch(/76/)
    expect(r?.why).toMatch(/post-surgery/)
    expect(r?.why).toMatch(/6-item short form/)
    expect(r?.why).toMatch(/app scores the full 12-item form/)
    expect(r?.why).toMatch(/return-to-sport lines sat in the 60s/)
    expect(r?.entries.map((e) => e.id)).toContain('mcpherson-2019-acl-rsi-second-injury')
  })
})

describe('a rule’s published critiques and its other studies (Nov 17 decision 3; PROGRAM-QUESTIONS 277, 278)', () => {
  it('critiquesFor: the sentence and the entries that dispute the method, best grade first, then newest', () => {
    const critiques = critiquesFor(evidence, 'training-load')
    expect(critiques?.says).toBe(evidence.ruleCritiques.find((r) => r.rule === 'training-load')?.says)
    expect(critiques?.entries.map((e) => [e.id, e.grade])).toEqual([
      ['dalen-lorentsen-2021-acwr-trial', 'moderate'],
      ['ding-2026-acwr-meta-analysis', 'very low'],
      ['impellizzeri-2021-acwr-chronic-load', 'very low'],
      ['nakaoka-2021-acwr-runners', 'very low'],
      ['impellizzeri-2020-acwr-pitfalls', 'very low'],
      ['impellizzeri-2020-training-load-part-1', 'very low'],
      ['impellizzeri-2020-training-load-part-2', 'very low'],
      ['wang-2020-acwr-lessons', 'very low'],
      ['lolli-2019-mathematical-coupling', 'very low'],
    ])
  })

  it('critiquesFor: KOOS has its own row since the Dec 31 review, every one of them very low, the newest first', () => {
    const critiques = critiquesFor(evidence, 'koos')
    expect(critiques?.says).toBe(evidence.ruleCritiques.find((r) => r.rule === 'koos')?.says)
    expect(critiques?.entries.map((e) => [e.id, e.grade])).toEqual([
      ['searle-2026-koos-ceiling-effects', 'very low'],
      ['quintana-2024-koos-structural-validity', 'very low'],
      ['hansen-2022-proms-content-validity', 'very low'],
      ['marmura-2022-koos-structural-validity', 'very low'],
      ['van-meer-2013-koos-or-ikdc', 'very low'],
      ['hambly-2010-ikdc-or-koos', 'very low'],
      ['comins-2008-koos-rasch', 'very low'],
    ])
  })

  it('a rule with no row has no critiques: null, never an empty block', () => {
    for (const rule of ['session-rpe', 'deload', 'pain-monitoring', 'criteria-progression', 'warm-up'] as const) expect(critiquesFor(evidence, rule), rule).toBeNull()
  })

  it('studiesFor: the rule’s entries that are not its critiques', () => {
    expect(studiesFor(evidence, 'training-load').map((e) => e.id)).toEqual([
      'griffin-2020-acwr-review',
      'buckthorpe-2019-late-stage-rehab',
      'murray-2017-ewma-vs-rolling',
      'williams-2017-better-ratio-letter',
      'gabbett-2016-training-injury-paradox',
      'hulin-2014-acute-workload-spikes',
    ])
    expect(studiesFor(evidence, 'session-rpe').map((e) => e.id)).toEqual([
      'mclaren-2018-internal-external-load',
      'haddad-2017-session-rpe-review',
      'hulin-2014-acute-workload-spikes',
      'day-2004-session-rpe-resistance',
      'foster-2001-session-rpe',
    ])
    expect(studiesFor(evidence, 'koos').map((e) => e.id)).toEqual([
      'frobell-2010-kanon-trial',
      'piussi-2022-pro-cutoffs',
      'losciale-2020-hop-association',
      'collins-2016-koos-measurement',
      'roos-2003-koos-overview',
      'roos-1998-koos-development',
    ])
    // A rule with no critiques row: every one of its entries is a study.
    expect(studiesFor(evidence, 'deload')).toEqual(entriesForRule(evidence, 'deload'))
  })

  it('every entry of a rule is reached exactly once through its critiques plus its studies', () => {
    for (const rule of ['training-load', 'session-rpe', 'koos', 'deload', 'warm-up'] as const) {
      const reached = [...(critiquesFor(evidence, rule)?.entries ?? []), ...studiesFor(evidence, rule)].map((e) => e.id)
      expect(new Set(reached).size, rule).toBe(reached.length)
      expect([...reached].sort(), rule).toEqual(entriesForRule(evidence, rule).map((e) => e.id).sort())
    }
  })

  it('a list without the row still parses, and then has no critiques', () => {
    const without = parseEvidence({ ...raw, ruleCritiques: [] })
    if (without.kind !== 'ok') throw new Error(without.error)
    expect(critiquesFor(without.evidence, 'training-load')).toBeNull()
    expect(studiesFor(without.evidence, 'training-load')).toHaveLength(15)
    expect(critiquesFor(without.evidence, 'koos')).toBeNull()
    expect(studiesFor(without.evidence, 'koos')).toHaveLength(13)
  })
})
