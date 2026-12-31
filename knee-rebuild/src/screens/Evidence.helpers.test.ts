import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import raw from '../../data/evidence.json'
import { critiquesFor, getEvidence, parseEvidence, studiesFor } from '../evidence/evidence.ts'
import { program } from '../program/program.ts'
import { Settings, type Run } from '../schema/index.ts'
import {
  ALL_INDIRECT,
  ATTRIBUTION,
  CONTESTED,
  CRITIQUES_HEADING,
  CRITIQUES_NOT_LISTED,
  EVIDENCE_LEAD,
  EVIDENCE_NOTE,
  NO_RATIONALE_NOTE,
  OPENS_OUTSIDE,
  citationLine,
  countWords,
  designWords,
  doiHref,
  entryView,
  evidenceView,
  gateEvidenceLines,
  gradeWords,
  indirectWords,
  linksFor,
  phasePatterns,
  populationWords,
  rationaleView,
  readWords,
  ruleEvidenceView,
  shortCite,
  toggleWords,
} from './Evidence.helpers.ts'
import { shortDate } from './LocationEditor.helpers.ts'
import { koosView, trainingLoadView } from './Progress.helpers.ts'
import { KoosSection, TrainingLoadSection } from './Progress.tsx'
import { GateCitation, RuleCaveat, RuleEvidence, Takeaway } from './program/Evidence.tsx'
import { Grade, START } from '../schema/evidence.ts'

const loaded = getEvidence()
const evidence = loaded.kind === 'ok' ? loaded.evidence : null
if (evidence === null) throw new Error('data/evidence.json didn’t parse')
/** The words a reader sees: tags gone, React's escapes undone. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
const byId = (id: string) => {
  const e = evidence.entries.find((x) => x.id === id)
  if (!e) throw new Error(`no entry ${id}`)
  return e
}
const settingsIn = (over: Partial<Settings> = {}): Settings =>
  Settings.parse({ injuredSide: program.injuredSide, startDate: '2026-11-02', dumbbellMax: 80, restTimerSeconds: 60, painPerSet: false, ...over })
type Entry = (typeof evidence.entries)[number]
const like = (over: Partial<Entry>): Entry => ({ ...byId('silbernagel-2007-pain-monitoring'), ...over })

describe('words, never color', () => {
  it('the four GRADE words', () => {
    expect(gradeWords('high')).toBe('High certainty (GRADE)')
    expect(gradeWords('moderate')).toBe('Moderate certainty (GRADE)')
    expect(gradeWords('low')).toBe('Low certainty (GRADE)')
    expect(gradeWords('very low')).toBe('Very low certainty (GRADE)')
  })
  it('every design in words', () => {
    expect(designWords('rct')).toBe('Randomized trial')
    expect(designWords('meta-analysis')).toBe('Meta-analysis')
    expect(designWords('systematic-review')).toBe('Systematic review')
    expect(designWords('cohort')).toBe('Cohort study')
    expect(designWords('case-control')).toBe('Case-control study')
    expect(designWords('cross-sectional')).toBe('Cross-sectional study')
    expect(designWords('diagnostic-accuracy')).toBe('Measurement study (reliability or accuracy)')
    expect(designWords('case-series')).toBe('Case series')
    expect(designWords('narrative-review')).toBe('Narrative review')
    expect(designWords('expert-opinion')).toBe('Expert consensus or opinion')
    expect(designWords('guideline')).toBe('Clinical practice guideline')
  })
  it('the population, the indirect line in your words, and abstract only', () => {
    expect(populationWords(byId('sturgill-2009-effusion-stroke-test'))).toBe('Studied: 75 outpatients aged 16-65 with a one-sided knee problem.')
    expect(indirectWords(byId('sturgill-2009-effusion-stroke-test'))).toBe('Indirect for your knee (not a non-operative multi-ligament sprain, or a different outcome), which costs one GRADE level unless it is already very low.')
    expect(indirectWords(like({ indirect: false }))).toBeNull()
    expect(readWords(byId('sturgill-2009-effusion-stroke-test'))).toBe('(abstract only)')
    expect(readWords(byId('svantesson-2024-mcl-nonoperative'))).toBeNull()
    // A record with no abstract (Nov 17; PROGRAM-QUESTIONS 278): the mark says the takeaway rests on the title.
    expect(readWords(byId('lolli-2019-mathematical-coupling'))).toBe('(title only: the record has no abstract)')
  })
  it('counts and the toggle', () => {
    expect(countWords(0)).toBe('No study listed yet')
    expect(countWords(1)).toBe('1 study')
    expect(countWords(3)).toBe('3 studies')
    expect(toggleWords(false, 1)).toBe('Show 1 study')
    expect(toggleWords(false, 3)).toBe('Show 3 studies')
    expect(toggleWords(true, 3)).toBe('Hide studies')
  })
  it('the fixed lines', () => {
    expect(ATTRIBUTION).toBe('Citations found through Europe PMC and PubMed (US National Library of Medicine).')
    expect(NO_RATIONALE_NOTE).toBe('Items without “Why this test” have no study listed yet; their lines come from program.md.')
    expect(EVIDENCE_LEAD).toBe('Published studies behind this phase, the rules it runs on and its movement patterns, for reading. Nothing here changes what the app prescribes.')
    expect(EVIDENCE_NOTE).toBe(
      'None of these studies is of a non-operative multi-ligament sprain: many are after ACL surgery, others are of tendon injuries, kneecap pain or uninjured people, so every one is graded down for that unless it is already very low. The grade is a word: high, moderate, low or very low certainty.',
    )
  })
  it('the note’s “every one is graded down … unless it is already very low” holds: each grade sits below its start, or the start is the floor', () => {
    expect(EVIDENCE_NOTE).toMatch(/every one is graded down for that unless it is already very low\./)
    expect(EVIDENCE_NOTE).not.toMatch(/^Most/)
    expect(evidence.entries.filter((e) => !e.indirect).map((e) => e.id)).toEqual([])
    const rank = (g: Grade) => Grade.options.indexOf(g)
    const startOf = (e: (typeof evidence.entries)[number]) => e.sourceGrade ?? START[e.assessedAs ?? 'opinion']
    // Graded down: the grade is at least one level below where the rule starts it.
    const notDown = evidence.entries.filter((e) => startOf(e) !== 'very low' && rank(e.grade) <= rank(startOf(e)))
    expect(notDown.map((e) => e.id)).toEqual([])
    // The exception the note names: a start already at the floor stays very low, and there are some.
    const atFloor = evidence.entries.filter((e) => startOf(e) === 'very low')
    expect(atFloor.length).toBeGreaterThan(0)
    expect(atFloor.filter((e) => e.grade !== 'very low').map((e) => e.id)).toEqual([])
    const afterSurgery = evidence.entries.filter((e) => /ACL reconstruction|ACLR|after ACL surgery|post-?surgical/i.test(e.population))
    expect(afterSurgery.length).toBeLessThan(evidence.entries.length / 2)
  })
})

describe('citations', () => {
  it('a short cite: the first author’s surname, whole, with et al. when more follow', () => {
    expect(shortCite(byId('silbernagel-2007-pain-monitoring'))).toBe('Silbernagel et al., 2007')
    expect(shortCite(byId('thomee-1997-pfps-pain-monitoring'))).toBe('Thomeé, 1997')
    expect(shortCite(byId('buckthorpe-2019-late-stage-rehab'))).toBe('Buckthorpe, 2019')
    expect(shortCite(byId('escamilla-2001-squat-biomechanics'))).toBe('Escamilla, 2001')
    expect(shortCite(byId('van-melick-2016-acl-practice-guideline'))).toBe('van Melick et al., 2016')
    expect(shortCite(byId('van-dyk-2019-nordic-hamstring'))).toBe('van Dyk et al., 2019')
    expect(shortCite(byId('della-villa-2026-on-field-rehab-cohort'))).toBe('Della Villa et al., 2026')
    expect(shortCite(byId('al-attar-2022-plyometric-acl-prevention'))).toBe('Al Attar et al., 2022')
    expect(shortCite(like({ authors: 'Hamrin Senorski E, Svantesson E.', year: 2020 }))).toBe('Hamrin Senorski et al., 2020')
    expect(shortCite(like({ authors: 'American College of Sports Medicine', year: 2009 }))).toBe('American College of Sports Medicine, 2009')
  })
  it('the citation line', () => {
    expect(citationLine(byId('silbernagel-2007-pain-monitoring'))).toBe(
      'Silbernagel KG, Thomeé R, Eriksson BI, Karlsson J. Continued sports activity, using a pain-monitoring model, during rehabilitation in patients with Achilles tendinopathy: a randomized controlled study. The American journal of sports medicine, 2007.',
    )
    expect(citationLine(byId('pamboris-2024-okc-ckc'))).toMatch(/^Pamboris GM, Pavlou K, Paraskevopoulos E, Mohagheghi AA\. Effect of open vs\. closed/)
    expect(citationLine(like({ title: 'No final stop' }))).toMatch(/No final stop\. The American/)
  })
  it('links: DOI, PubMed, Europe PMC, in that order, each only from its id', () => {
    expect(linksFor(byId('smith-2017-painful-exercise'))).toEqual([
      { label: 'DOI', href: 'https://doi.org/10.1136/bjsports-2016-097383' },
      { label: 'PubMed', href: 'https://pubmed.ncbi.nlm.nih.gov/28596288/' },
      { label: 'Europe PMC', href: 'https://europepmc.org/article/MED/28596288' },
    ])
    expect(linksFor(like({ doi: undefined })).map((l) => l.label)).toEqual(['PubMed', 'Europe PMC'])
  })
  it('a DOI with reserved characters (an old SICI) is encoded per segment', () => {
    expect(doiHref('10.1002/(SICI)1097-4636(199709)36:3<345::AID-JBM9>3.0.CO;2-B')).toBe(
      'https://doi.org/10.1002/(SICI)1097-4636(199709)36%3A3%3C345%3A%3AAID-JBM9%3E3.0.CO%3B2-B',
    )
    expect(doiHref('10.1000/a#b?c')).toBe('https://doi.org/10.1000/a%23b%3Fc')
  })
  it('an entry’s view: words in order, no relevance note shown', () => {
    const v = entryView(byId('sturgill-2009-effusion-stroke-test'))
    expect(v.title).toBe('Interrater reliability of a clinical scale to assess knee joint effusion.')
    expect(v.kindLine).toBe('Measurement study (reliability or accuracy) · Very low certainty (GRADE)')
    expect(v.takeaway).toMatch(/^Physical therapists grading knee swelling/)
    expect(v.readMark).toBe('(abstract only)')
    expect(v.graded).toMatch(/^How it was graded: Measurement-reliability study, so it starts at low\./)
    expect(JSON.stringify(v)).not.toMatch(/Why it’s here/)
    expect(v.links[0]?.ariaLabel).toBe('DOI: Sturgill et al., 2009, opens in the browser')
  })
})

describe('the Program screen’s Evidence view', () => {
  it('phase 1’s patterns: the whole phase’s templates, in enum order', () => {
    expect(phasePatterns(settingsIn())).toEqual(['squat', 'quad', 'hinge', 'single-leg', 'hamstring', 'hip', 'calf', 'balance', 'push', 'pull', 'core', 'carry', 'cardio'])
    expect(phasePatterns(settingsIn({ currentPhase: 2 }))).toContain('plyo')
    expect(phasePatterns(settingsIn({ currentPhase: 4 }))).toEqual([])
  })

  it('sections: the phase, the rules, then each pattern, with counts in words', () => {
    const view = evidenceView(1, phasePatterns(settingsIn()))
    if (view.kind !== 'ok') throw new Error(view.words)
    expect(view.sections.map((s) => s.id)).toEqual(['phase-1', 'rules', 'squat', 'quad', 'hinge', 'single-leg', 'hamstring', 'hip', 'calf', 'balance', 'push', 'pull', 'core', 'carry', 'cardio'])
    expect(view.sections[0]?.heading).toBe('Phase 1 · Foundation')
    expect(view.sections[0]?.countWords).toBe('5 studies')
    const rules = view.sections[1]
    expect(rules?.heading).toBe('Rules the app runs on')
    expect(rules?.groups.map((g) => [g.heading, g.countWords])).toEqual([
      ['Pain monitoring (clean, hold, back-off)', '6 studies'],
      ['Gates, not dates', '7 studies'],
      ['Deload weeks', '4 studies'],
      ['Warm-up', '9 studies'],
    ])
    expect(view.sections.find((s) => s.id === 'push')?.countWords).toBe('3 studies')
    expect(view.sections.filter((s) => s.count === 0).map((s) => s.id)).toEqual([])
    expect(view.sections.find((s) => s.id === 'single-leg')?.heading).toBe('Single-leg')
    expect(view.patternsNote).toBeNull()
    // The date is the list's own: it moves whenever the list is curated again.
    expect(view.footer).toEqual([ATTRIBUTION, `Curated by hand on ${shortDate(evidence.curatedOn)} from searches saved with the app.`, 'Studies open in the browser; the app itself never contacts these sites.'])
    expect(view.footer[1]).toMatch(/^Curated by hand on [A-Z][a-z]{2} \d{1,2} from searches saved with the app\.$/)
  })

  it('the measures Progress shows never reach this view: for every phase it is the view of a list without them (Nov 17; PROGRAM-QUESTIONS 278)', () => {
    const progressTopics = ['training-load', 'session-rpe', 'koos']
    const cited = new Set(raw.gateRationales.flatMap((r) => r.entryIds))
    const entries = raw.entries
      .map((e) => ({ ...e, appRules: e.appRules.filter((r) => !progressTopics.includes(r)) }))
      .filter((e) => e.phases.length + e.patterns.length + e.appRules.length > 0 || cited.has(e.id))
    // The 20 papers placed on Nov 17's decision carry nothing else, so they go; the three retagged ones stay where they were.
    expect(raw.entries.length - entries.length).toBe(20)
    const without = parseEvidence({ ...raw, entries, ruleCritiques: [] })
    if (without.kind !== 'ok') throw new Error(without.error)
    for (const phase of [1, 2, 3, 4]) {
      const patterns = phasePatterns(settingsIn({ currentPhase: phase }))
      const view = evidenceView(phase, patterns)
      expect(view, `phase ${phase}`).toEqual(evidenceView(phase, patterns, without))
      if (view.kind !== 'ok') throw new Error(view.words)
      const rules = view.sections.find((s) => s.id === 'rules')
      expect(rules?.groups.map((g) => g.id), `phase ${phase}`).toEqual(['rule-pain-monitoring', 'rule-criteria-progression', 'rule-deload', 'rule-warm-up'])
    }
  })

  it('phase 4 has no patterns, and says so', () => {
    const view = evidenceView(4, [])
    if (view.kind !== 'ok') throw new Error(view.words)
    expect(view.sections.map((s) => s.id)).toEqual(['phase-4', 'rules'])
    expect(view.sections[0]?.heading).toBe('Phase 4 · Lacrosse')
    expect(view.patternsNote).toBe('Phase 4’s sessions aren’t written yet, so there are no movement patterns to list.')
  })

  it('a list that didn’t parse is a sentence, and nothing the app prescribes depends on it', () => {
    const view = evidenceView(1, ['squat'], parseEvidence({ ...raw, version: 2 }))
    expect(view.kind).toBe('error')
    expect(view.kind === 'error' ? view.words : '').toMatch(/^The evidence list didn’t load \(version: .+\)\. Nothing the app prescribes depends on it\.$/)
  })
})

describe('the Gates screen’s “Why this test”', () => {
  it('an item with studies: the sentence and the citations', () => {
    const r = rationaleView('g1-clean-weeks')
    expect(r?.why).toMatch(/^Loading through pain that stays within set limits/)
    expect(r?.citations.map((c) => c.cite)).toEqual(['Sprague et al., 2021', 'Silbernagel et al., 2007'])
    expect(r?.citations[0]?.kindLine).toBe('Randomized trial · Low certainty (GRADE)')
    expect(r?.citations[0]?.gateLine).toBe('Sprague et al., 2021, Randomized trial: Low certainty (GRADE).')
  })
  it('an item without: null, and the lines under the checklist', () => {
    const gateRationales = raw.gateRationales.filter((r) => !['g1-stance', 'g3-trust'].includes(r.itemId))
    const cited = new Set(gateRationales.flatMap((r) => r.entryIds))
    // Studies cited only by the dropped rationales would show nowhere, so they go too.
    const entries = raw.entries.filter((e) => e.phases.length + e.patterns.length + e.appRules.length > 0 || cited.has(e.id))
    const without = parseEvidence({ ...raw, entries, gateRationales })
    expect(without.kind).toBe('ok')
    expect(rationaleView('g1-stance', without)).toBeNull()
    expect(gateEvidenceLines(['g1-clean-weeks', 'g1-sl-leg-press', 'g1-stance', 'g1-run'], without)).toEqual([ATTRIBUTION, NO_RATIONALE_NOTE])
    expect(gateEvidenceLines(['g1-stance', 'g3-trust'], without)).toEqual([])
    expect(rationaleView('g1-clean-weeks', parseEvidence(null))).toBeNull()
  })
  it('with the completed list every gate has a rationale on every item, so only the attribution shows', () => {
    expect(gateEvidenceLines(['g1-clean-weeks', 'g1-sl-leg-press', 'g1-stance', 'g1-run'])).toEqual([ATTRIBUTION])
    expect(gateEvidenceLines(['g2-step-down', 'g2-sl-leg-press', 'g2-bulgarian', 'g2-calf-raises', 'g2-no-swelling'])).toEqual([ATTRIBUTION])
    const g3 = ['g3-single-hop', 'g3-triple-hop', 'g3-crossover-hop', 'g3-six-meter-timed-hop', 'g3-sl-leg-press-8rm', 'g3-acl-rsi', 'g3-no-swelling-plyo', 'g3-trust', 'g3-sign-off']
    expect(gateEvidenceLines(g3)).toEqual([ATTRIBUTION])
  })
})

/*
 * The two display checks a reviewer asked for (Batch F completion, PROGRAM-QUESTIONS 202): rendered to
 * markup with React's server renderer, since the test run has no DOM. Each fails if the mark it pins
 * disappears from what Shawn sees.
 */
describe('what the screens render', () => {
  const abstractOnly = evidence.entries.filter((e) => e.read === 'abstract-only')
  const fullText = evidence.entries.filter((e) => e.read === 'full-text')
  const titleOnly = evidence.entries.filter((e) => e.read === 'title-only')

  it('a rendered takeaway read from the abstract alone ends with the “(abstract only)” mark, one read from the title alone says so, and a full-text one has no mark', () => {
    expect(abstractOnly.length).toBeGreaterThan(0)
    expect(fullText.length).toBeGreaterThan(0)
    expect(titleOnly.map((e) => e.id).sort()).toEqual(['lolli-2019-mathematical-coupling', 'williams-2017-better-ratio-letter'])
    for (const e of abstractOnly) expect(text(renderToStaticMarkup(createElement(Takeaway, { entry: entryView(e) }))), e.id).toBe(`${e.takeaway} (abstract only)`)
    for (const e of titleOnly) expect(text(renderToStaticMarkup(createElement(Takeaway, { entry: entryView(e) }))), e.id).toBe(`${e.takeaway} (title only: the record has no abstract)`)
    for (const e of fullText) expect(text(renderToStaticMarkup(createElement(Takeaway, { entry: entryView(e) }))), e.id).toBe(e.takeaway)
    // No entry is left without a rule for its mark: the three ways of reading are all there are.
    expect(abstractOnly.length + titleOnly.length + fullText.length).toBe(evidence.entries.length)
  })

  it('every citation under a gate’s “Why this test” renders its grade, then who was studied and the indirect line', () => {
    let checked = 0
    for (const r of evidence.gateRationales) {
      const view = rationaleView(r.itemId)
      if (view === null) throw new Error(`${r.itemId} has no rationale view`)
      for (const c of view.citations) {
        const entry = byId(c.id)
        const words = text(renderToStaticMarkup(createElement(GateCitation, { citation: c })))
        const graded = `${shortCite(entry)}, ${designWords(entry.design)}: ${gradeWords(entry.grade)}.`
        const studied = `${populationWords(entry)} ${indirectWords(entry) ?? ''}`.trim()
        expect(words.startsWith(`${graded}${studied}`), `${r.itemId}: ${c.id} reads “${words.slice(0, 160)}…”`).toBe(true)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(30)
  })
})

/*
 * Shawn's Nov 17 decision 3: "yes published critiques should always show" (PROGRAM-QUESTIONS 277 to
 * 279). The view below is what Progress shows with the load warning and with KOOS. It takes the
 * topic and the bundled list and nothing else, which is how "always" is kept: no load, warning, week
 * or mode can reach it. The second describe renders the real sections to prove it on the markup.
 */
describe('Progress: the published critiques of the load warning’s method, and the studies behind a measure', () => {
  const critiques = critiquesFor(evidence, 'training-load')
  if (critiques === null) throw new Error('the data has no critique row for the training load')
  const view = ruleEvidenceView('training-load')

  it('the sentence says the ratio is contested, names both sides and gives no verdict', () => {
    expect(view.says).toBe(critiques.says)
    expect(view.says).toMatch(/^The acute:chronic workload ratio behind this warning is contested in published research: /)
    expect(view.says).toContain('some studies link its spikes to injury')
    expect(view.says).toContain('the papers listed below dispute')
    expect(view.says).not.toMatch(/debunk|disprove|discredit|refute|invalid|useless|wrong|proven|settled|ignore/i)
    // The sentence the screen falls back to opens the same way, so the two can never say different things.
    expect(view.says?.startsWith(CONTESTED.replace(/\.$/, ''))).toBe(true)
    expect(view.problem).toBeNull()
  })

  it('the critiques are the data’s own, the strongest first: the one randomized trial leads', () => {
    expect(view.critiquesHeading).toBe(CRITIQUES_HEADING)
    expect(CRITIQUES_HEADING).toBe('Published critiques')
    expect(view.critiques.map((c) => c.id)).toEqual(critiques.entries.map((e) => e.id))
    expect(view.critiques.map((c) => c.id)).toEqual([
      'dalen-lorentsen-2021-acwr-trial',
      'ding-2026-acwr-meta-analysis',
      'impellizzeri-2021-acwr-chronic-load',
      'nakaoka-2021-acwr-runners',
      'impellizzeri-2020-acwr-pitfalls',
      'wang-2020-acwr-lessons',
      'lolli-2019-mathematical-coupling',
    ])
    expect(view.critiques[0]?.gateLine).toBe('Dalen-Lorentsen et al., 2021, Randomized trial: Moderate certainty (GRADE).')
    for (const c of view.critiques) {
      const entry = byId(c.id)
      expect(c.gateLine, c.id).toBe(`${shortCite(entry)}, ${designWords(entry.design)}: ${gradeWords(entry.grade)}.`)
      expect(c.population, c.id).toBe(populationWords(entry))
      expect(c.takeaway, c.id).toBe(entry.takeaway)
      expect(c.readMark, c.id).toBe(readWords(entry))
      expect(c.links.map((l) => l.label), c.id).toEqual(linksFor(entry).map((l) => l.label))
      expect(c.links.length, c.id).toBeGreaterThanOrEqual(2)
    }
    // The editorial read by its title alone is among them, and says so.
    expect(view.critiques.find((c) => c.id === 'lolli-2019-mathematical-coupling')?.readMark).toBe('(title only: the record has no abstract)')
  })

  it('the indirect line is said once above the critiques when every one carries it, and stays on each when they differ or there is one', () => {
    for (const e of critiques.entries) expect(e.indirect, e.id).toBe(true)
    expect(view.critiquesIndirect).toBe(ALL_INDIRECT)
    expect(ALL_INDIRECT).toBe(`Each is i${(indirectWords({ indirect: true }) ?? '').slice(1)}`)
    for (const c of view.critiques) expect(c.indirect, c.id).toBeNull()

    // One critique that is direct for his knee: nothing is said for the list, and each keeps its own line.
    const firstId = critiques.entries[0]?.id
    const mixed = { ...evidence, entries: evidence.entries.map((e) => (e.id === firstId ? { ...e, indirect: false } : e)) }
    const mixedView = ruleEvidenceView('training-load', { kind: 'ok', evidence: mixed })
    expect(mixedView.critiquesIndirect).toBeNull()
    expect(mixedView.critiques.find((c) => c.id === firstId)?.indirect).toBeNull()
    for (const c of mixedView.critiques.filter((x) => x.id !== firstId)) expect(c.indirect, c.id).toBe(indirectWords({ indirect: true }))

    // A single critique keeps its line beside its population, as a gate's citation does.
    const lone = { ...evidence, ruleCritiques: [{ rule: 'training-load' as const, says: critiques.says, entryIds: [firstId ?? ''] }] }
    const loneView = ruleEvidenceView('training-load', { kind: 'ok', evidence: lone })
    expect(loneView.critiques.map((c) => c.id)).toEqual([firstId])
    expect(loneView.critiquesIndirect).toBeNull()
    expect(loneView.critiques[0]?.indirect).toBe(indirectWords({ indirect: true }))
  })

  it('the other studies sit behind one toggle in two groups, and every paper on the load or on session RPE shows exactly once', () => {
    const studies = view.studies
    if (studies === null) throw new Error('no studies')
    expect(studies.heading).toBe('Studies behind the training load')
    expect(studies.entries).toEqual([])
    expect(studies.groups.map((g) => g.heading)).toEqual(['The recent rate against the longer one', 'Session RPE, the effort number each load is built from'])
    const [comparison, rpe] = studies.groups
    expect(comparison?.entries.map((e) => e.id)).toEqual(studiesFor(evidence, 'training-load').map((e) => e.id))
    // Hulin 2014 carries both topics: it shows with the comparison and not a second time under session RPE.
    const comparisonIds = new Set(comparison?.entries.map((e) => e.id))
    expect(comparisonIds.has('hulin-2014-acute-workload-spikes')).toBe(true)
    expect(rpe?.entries.map((e) => e.id)).toEqual(
      studiesFor(evidence, 'session-rpe')
        .map((e) => e.id)
        .filter((id) => !comparisonIds.has(id)),
    )
    expect(comparison?.countWords).toBe('6 studies')
    expect(rpe?.countWords).toBe('4 studies')
    expect(studies.count).toBe(10)
    expect(studies.countWords).toBe('10 studies')
    expect(toggleWords(false, studies.count)).toBe('Show 10 studies')

    const shown = [...view.critiques.map((c) => c.id), ...studies.groups.flatMap((g) => g.entries.map((e) => e.id))]
    expect(new Set(shown).size).toBe(shown.length)
    const carried = evidence.entries.filter((e) => e.appRules.includes('training-load') || e.appRules.includes('session-rpe')).map((e) => e.id)
    expect([...shown].sort()).toEqual([...carried].sort())
    expect(shown.length).toBe(17)
    expect(view.footer).toEqual([ATTRIBUTION, OPENS_OUTSIDE])
  })

  it('KOOS: its studies behind a toggle, no caveat and no critiques', () => {
    const koos = ruleEvidenceView('koos')
    expect(koos.says).toBeNull()
    expect(koos.problem).toBeNull()
    expect(koos.critiques).toEqual([])
    expect(koos.critiquesIndirect).toBeNull()
    expect(koos.studies?.heading).toBe('Studies behind KOOS')
    expect(koos.studies?.groups).toEqual([])
    expect(koos.studies?.entries.map((e) => e.id)).toEqual(studiesFor(evidence, 'koos').map((e) => e.id))
    expect(koos.studies?.entries.map((e) => e.id).sort()).toEqual(evidence.entries.filter((e) => e.appRules.includes('koos')).map((e) => e.id).sort())
    expect(koos.studies?.count).toBe(6)
    expect(koos.studies?.countWords).toBe('6 studies')
    // The one randomized trial leads here too, and each study keeps its own indirect line (they are behind a tap).
    expect(koos.studies?.entries[0]?.gateLine).toBe('Frobell et al., 2010, Randomized trial: Moderate certainty (GRADE).')
    for (const e of koos.studies?.entries ?? []) expect(e.indirect, e.id).toBe(indirectWords(byId(e.id)))
    expect(koos.footer).toEqual([ATTRIBUTION, OPENS_OUTSIDE])
  })

  it('a list that didn’t load still says the method is contested, and says why the papers are missing', () => {
    const broken = parseEvidence({ version: 1, entries: 'no' })
    expect(broken.kind).toBe('error')
    const load = ruleEvidenceView('training-load', broken)
    expect(load.says).toBe(CONTESTED)
    expect(CONTESTED).toBe('The acute:chronic workload ratio behind this warning is contested in published research.')
    expect(load.problem).toMatch(/^The list of studies didn’t load \(.+\)\. Nothing the app prescribes depends on it\.$/)
    expect(load.critiques).toEqual([])
    expect(load.critiquesIndirect).toBeNull()
    expect(load.studies).toBeNull()
    expect(load.footer).toEqual([])
    // KOOS has no caveat to keep; it says the list didn't load and nothing else.
    const koos = ruleEvidenceView('koos', broken)
    expect(koos.says).toBeNull()
    expect(koos.problem).toBe(load.problem)
    expect(koos.studies).toBeNull()
  })

  it('a list with no critique row still says so, and its papers fall back among the studies', () => {
    const rowless = ruleEvidenceView('training-load', { kind: 'ok', evidence: { ...evidence, ruleCritiques: [] } })
    expect(rowless.says).toBe(CONTESTED)
    expect(rowless.problem).toBe(CRITIQUES_NOT_LISTED)
    expect(CRITIQUES_NOT_LISTED).toBe('The critiques aren’t listed in this build. That is a fault in the list, not a finding.')
    expect(rowless.critiques).toEqual([])
    expect(rowless.studies?.count).toBe(17)
    expect(rowless.studies?.groups.flatMap((g) => g.entries.map((e) => e.id))).toContain('dalen-lorentsen-2021-acwr-trial')
    // KOOS never had a row: no caveat, no fault.
    const koos = ruleEvidenceView('koos', { kind: 'ok', evidence: { ...evidence, ruleCritiques: [] } })
    expect(koos.says).toBeNull()
    expect(koos.problem).toBeNull()
  })
})

describe('what Progress renders with the load warning and with KOOS', () => {
  const START_DATE = '2026-11-02'
  const run = (id: string, date: string, minutes: number, rpe: number): Run => ({ id, date, type: 'easy', miles: 3, minutes, effort: 'easy', maxPain: 1, strides: false, tempo: false, rpe })
  /** Every day from Nov 2 for `days` days. */
  const daily = (days: number, minutes: number, rpe: number) =>
    Array.from({ length: days }, (_, i) => {
      const d = new Date(Date.UTC(2026, 10, 2 + i))
      return run(`d${i}`, d.toISOString().slice(0, 10), minutes, rpe)
    })
  const mondays = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']
  /** One history per state the warning has (trainingLoadWarning in Progress.helpers.ts), and a deload-week skew. */
  const STATES: { name: string; runs: Run[]; today: string; mark: string | null; opens: string }[] = [
    { name: 'nothing logged', runs: [], today: '2026-11-05', mark: null, opens: 'Nothing logged yet.' },
    { name: 'history still building', runs: [run('a', '2026-11-02', 30, 3)], today: '2026-11-11', mark: null, opens: 'No comparison yet:' },
    { name: 'nothing to compare against', runs: [run('a', '2026-11-02', 30, 3)], today: '2027-02-20', mark: null, opens: 'No training load is counted in' },
    { name: 'steady', runs: daily(43, 30, 4), today: '2026-12-15', mark: '– Steady', opens: 'Your recent week-rate of training load is' },
    { name: 'the warning firing', runs: [...mondays.map((d, i) => run(`c${i}`, d, 30, 3)), run('x', '2026-12-13', 120, 9), run('y', '2026-12-14', 120, 9)], today: '2026-12-15', mark: '↑ High', opens: 'Your recent week-rate of training load is' },
    { name: 'a drop', runs: [...mondays.map((d, i) => run(`c${i}`, d, 100, 5)), run('x', '2026-12-14', 10, 1)], today: '2026-12-15', mark: '↓ Low', opens: 'Your recent week-rate of training load is' },
  ]
  const rendered = STATES.map((s) => {
    const training = trainingLoadView({ records: [], runs: s.runs, startDate: START_DATE, today: s.today, templates: program.templates })
    return { ...s, training, html: renderToStaticMarkup(createElement(TrainingLoadSection, { training })) }
  })
  const caveat = renderToStaticMarkup(createElement(RuleCaveat, { topic: 'training-load' }))
  const papers = renderToStaticMarkup(createElement(RuleEvidence, { topic: 'training-load' }))
  const view = ruleEvidenceView('training-load')

  it('the histories reach every state the warning has', () => {
    for (const s of rendered) {
      expect(s.training.warning.mark, s.name).toBe(s.mark)
      expect(s.training.warning.text.startsWith(s.opens), `${s.name}: ${s.training.warning.text}`).toBe(true)
    }
    expect(new Set(rendered.map((s) => s.training.warning.text)).size).toBe(rendered.length)
    expect(rendered.some((s) => s.training.skews.length > 0)).toBe(true)
    expect(rendered.filter((s) => !s.training.any).map((s) => s.name)).toEqual(['nothing logged'])
  })

  it('in every state the caveat stands straight after the warning’s own lines and before the chart', () => {
    expect(text(caveat)).toBe(view.says)
    for (const s of rendered) {
      const words = text(s.html)
      const warningAt = words.indexOf(s.training.warning.text)
      const caveatAt = words.indexOf(view.says ?? 'no sentence')
      expect(warningAt, s.name).toBeGreaterThan(-1)
      expect(caveatAt, s.name).toBeGreaterThan(warningAt)
      // Only the warning's own lines (its HR line and what skews it) may sit between the two.
      const between = words.slice(warningAt + s.training.warning.text.length, caveatAt)
      expect(between, s.name).toBe([s.training.hrLine ?? '', ...s.training.skews].join(''))
      // The chart, or the line that stands in for it, comes after the caveat; the papers come last.
      const chartAt = s.html.indexOf(s.training.any ? '<svg' : 'Log a session or run to see this.')
      expect(chartAt, s.name).toBeGreaterThan(s.html.indexOf(caveat))
      expect(s.html.indexOf(papers), s.name).toBeGreaterThan(chartAt)
      expect(s.html.endsWith(`${papers}</section>`), s.name).toBe(true)
    }
  })

  it('in every state every critique is open in full: its grade in words, who was studied, the takeaway with its read mark, its links', () => {
    expect(view.critiques.length).toBe(7)
    for (const s of rendered) {
      const words = text(s.html)
      expect(words, s.name).toContain(CRITIQUES_HEADING)
      expect(words, s.name).toContain(ALL_INDIRECT)
      let at = words.indexOf(CRITIQUES_HEADING)
      for (const c of view.critiques) {
        const entry = byId(c.id)
        const block = `${c.gateLine}${c.population}${entry.takeaway}${c.readMark ? ` ${c.readMark}` : ''}${c.links.map((l) => l.label).join('')}`
        const next = words.indexOf(block, at)
        expect(next, `${s.name}: ${c.id}`).toBeGreaterThan(at)
        at = next
        for (const l of c.links) expect(s.html, `${s.name}: ${c.id} ${l.label}`).toContain(`href="${l.href}" target="_blank" rel="noopener noreferrer" aria-label="${l.ariaLabel}"`)
      }
      for (const line of [ATTRIBUTION, OPENS_OUTSIDE]) expect(words, s.name).toContain(line)
    }
  })

  it('the caveat and the papers are the same bytes in every state: nothing about the load reaches them', () => {
    for (const s of rendered) {
      expect(s.html.split(caveat).length - 1, s.name).toBe(1)
      expect(s.html.split(papers).length - 1, s.name).toBe(1)
    }
    // Taking them out leaves each state's own words, which differ; so the check above is not vacuous.
    const rest = rendered.map((s) => s.html.replace(caveat, '').replace(papers, ''))
    expect(new Set(rest).size).toBe(rendered.length)
  })

  it('the other studies are closed until tapped: the toggle is there with its count, and none of their words is', () => {
    const studies = view.studies
    if (studies === null) throw new Error('no studies')
    for (const s of rendered) {
      expect(s.html, s.name).toContain('aria-expanded="false" aria-controls="evidence-training-load-studies"')
      expect(s.html, s.name).toContain('<div id="evidence-training-load-studies"></div>')
      const words = text(s.html)
      expect(words, s.name).toContain(`${studies.heading}Show 10 studies`)
      for (const g of studies.groups) {
        expect(words, s.name).not.toContain(g.heading)
        for (const e of g.entries) {
          expect(words, `${s.name}: ${e.id}`).not.toContain(e.takeaway)
          expect(words, `${s.name}: ${e.id}`).not.toContain(e.gateLine)
        }
      }
    }
  })

  it('KOOS shows its studies’ toggle above the form’s button, closed, with no caveat and no critiques', () => {
    const koos = ruleEvidenceView('koos')
    expect(renderToStaticMarkup(createElement(RuleCaveat, { topic: 'koos' }))).toBe('')
    for (const today of ['2026-11-05', '2027-01-20']) {
      const html = renderToStaticMarkup(createElement(KoosSection, { koos: koosView({ entries: [], today }) }))
      const words = text(html)
      expect(words).toContain('Studies behind KOOSShow 6 studiesOpen the KOOS form')
      expect(html).toContain('aria-expanded="false" aria-controls="evidence-koos-studies"')
      expect(words).not.toContain(CRITIQUES_HEADING)
      expect(words).not.toContain('contested')
      for (const e of koos.studies?.entries ?? []) expect(words, e.id).not.toContain(e.takeaway)
      // Closed, the attribution waits with the studies: the section's own words stay as short as they were.
      expect(words).not.toContain(ATTRIBUTION)
    }
  })
})
