import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import raw from '../../data/evidence.json'
import type { Loaded } from '../evidence/evidence.ts'

/*
 * What Progress shows when the bundled list can't give the sentence (Dec 31 review). The helpers'
 * own tests hand `ruleEvidenceView` a broken list; nothing rendered the sections with one, so the
 * screen could drop the fixed sentence, or the line that says why the papers are missing, with
 * every test passing. Here the list the screen loads is swapped for a broken one and the real
 * sections are rendered: "published critiques should always show" (Shawn, Nov 17) has to hold on
 * the day the list is the thing that broke.
 */
const state = vi.hoisted(() => ({ loaded: null as unknown }))
vi.mock('../evidence/evidence.ts', async (original) => {
  const actual = await original<typeof import('../evidence/evidence.ts')>()
  return { ...actual, getEvidence: () => (state.loaded ?? actual.getEvidence()) as Loaded }
})

const { parseEvidence } = await import('../evidence/evidence.ts')
const { ALL_INDIRECT, ATTRIBUTION, CONTESTED, CRITIQUES_HEADING, CRITIQUES_NOT_LISTED, KOOS_CONTESTED, OPENS_OUTSIDE, ruleEvidenceView } = await import('./Evidence.helpers.ts')
const { koosView, trainingLoadView } = await import('./Progress.helpers.ts')
const { KoosSection, TrainingLoadSection } = await import('./Progress.tsx')
const { program } = await import('../program/program.ts')

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')

const training = trainingLoadView({ records: [], runs: [], startDate: '2026-11-02', today: '2026-11-05', templates: program.templates })
const loadSection = () => text(renderToStaticMarkup(createElement(TrainingLoadSection, { training })))
const koosSection = () => text(renderToStaticMarkup(createElement(KoosSection, { koos: koosView({ entries: [], today: '2026-11-05' }) })))
const WARNING = training.warning.text
const KOOS_EMPTY = koosView({ entries: [], today: '2026-11-05' }).empty

beforeEach(() => {
  state.loaded = null
})

describe('Progress when the list of studies can’t give the sentence', () => {
  it('the mock is the list the screen reads: with nothing swapped in, the sections show the list’s own sentences', () => {
    const load = ruleEvidenceView('training-load')
    const koos = ruleEvidenceView('koos')
    expect(load.problem).toBeNull()
    expect(loadSection()).toContain(`${WARNING}${load.says}`)
    expect(koosSection()).toContain(`${koos.says}${KOOS_EMPTY}`)
  })

  it('an unreadable list: each measure keeps its fixed sentence, says why the papers are missing, and shows no paper', () => {
    state.loaded = parseEvidence({ version: 1, entries: 'no' })
    expect((state.loaded as Loaded).kind).toBe('error')
    const problem = ruleEvidenceView('training-load').problem ?? 'no reason given'
    expect(problem).toMatch(/^The list of studies didn’t load \(.+\)\. Nothing the app prescribes depends on it\.$/)

    const load = loadSection()
    // The fixed sentence and the reason stand straight after the warning, where the list's sentence would.
    expect(load).toContain(`${WARNING}${CONTESTED}${problem}Log a session or run to see this.`)
    expect(load.split(CONTESTED).length - 1).toBe(1)
    for (const gone of [CRITIQUES_HEADING, ALL_INDIRECT, 'Studies behind the training load', ATTRIBUTION, OPENS_OUTSIDE]) expect(load, gone).not.toContain(gone)

    const koos = koosSection()
    expect(koos).toContain(`A KOOS check is due — none entered yet.${KOOS_CONTESTED}${problem}${KOOS_EMPTY}Open the KOOS form`)
    expect(koos.endsWith('Open the KOOS form')).toBe(true)
    for (const gone of [CRITIQUES_HEADING, ALL_INDIRECT, 'Studies behind KOOS', ATTRIBUTION, OPENS_OUTSIDE]) expect(koos, gone).not.toContain(gone)
  })

  it('a list with no critique rows: the fixed sentence, the fault said as a fault, and the papers back among the studies', () => {
    state.loaded = parseEvidence({ ...raw, ruleCritiques: [] })
    expect((state.loaded as Loaded).kind).toBe('ok')

    const load = loadSection()
    expect(load).toContain(`${WARNING}${CONTESTED}${CRITIQUES_NOT_LISTED}Log a session or run to see this.`)
    expect(load).not.toContain(CRITIQUES_HEADING)
    expect(load).toContain('Studies behind the training loadShow 19 studies')

    const koos = koosSection()
    expect(koos).toContain(`${KOOS_CONTESTED}${CRITIQUES_NOT_LISTED}${KOOS_EMPTY}Open the KOOS formStudies behind KOOSShow 13 studies`)
    expect(koos).not.toContain(CRITIQUES_HEADING)
  })

  it('one row missing: that measure says so, and the other is untouched', () => {
    state.loaded = parseEvidence({ ...raw, ruleCritiques: raw.ruleCritiques.filter((r) => r.rule !== 'koos') })
    expect((state.loaded as Loaded).kind).toBe('ok')
    expect(koosSection()).toContain(`${KOOS_CONTESTED}${CRITIQUES_NOT_LISTED}`)
    const load = loadSection()
    expect(load).not.toContain(CRITIQUES_NOT_LISTED)
    expect(load).toContain(`${CRITIQUES_HEADING}${ALL_INDIRECT}`)
    expect(load).toContain('Studies behind the training loadShow 10 studies')
  })
})
