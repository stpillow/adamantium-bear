import { PROGRAM } from '../app/session.ts'
import { critiquesFor, entriesForPattern, entriesForPhase, entriesForRule, getEvidence, rationaleFor, studiesFor, type Loaded } from '../evidence/evidence.ts'
import { Pattern, type Settings } from '../schema/index.ts'
import type { AppRule, Design, EvidenceEntry, Grade } from '../schema/evidence.ts'
import { currentTemplates, shortDate } from './LocationEditor.helpers.ts'
import { patternWords } from './Program.helpers.ts'

/*
 * The evidence layer's words and view models (Batch F, PROGRAM-QUESTIONS 191 to 201): the Program
 * screen's Evidence view, the Gates screen's "Why this test" and, since Nov 17, the published
 * critiques and studies Progress shows beside the load warning and KOOS (277 to 279). Read-only
 * presentation of the bundled, hand-curated list: no citation changes a prescription, a reading, a
 * gate verdict, a load or a warning, and nothing here fetches. A citation's link is a plain
 * navigation Shawn taps.
 */

export const ATTRIBUTION = 'Citations found through Europe PMC and PubMed (US National Library of Medicine).'
export const NO_RATIONALE_NOTE = 'Items without “Why this test” have no study listed yet; their lines come from program.md.'
export const EVIDENCE_LEAD = 'Published studies behind this phase, the rules it runs on and its movement patterns, for reading. Nothing here changes what the app prescribes.'
export const EVIDENCE_NOTE =
  'None of these studies is of a non-operative multi-ligament sprain: many are after ACL surgery, others are of tendon injuries, kneecap pain or uninjured people, so every one is graded down for that unless it is already very low. The grade is a word: high, moderate, low or very low certainty.'
export const OPENS_OUTSIDE = 'Studies open in the browser; the app itself never contacts these sites.'
export const PHASE_4_PATTERNS = 'Phase 4’s sessions aren’t written yet, so there are no movement patterns to list.'

const GRADE_WORDS: Readonly<Record<Grade, string>> = {
  high: 'High certainty (GRADE)',
  moderate: 'Moderate certainty (GRADE)',
  low: 'Low certainty (GRADE)',
  'very low': 'Very low certainty (GRADE)',
}
export const gradeWords = (g: Grade) => GRADE_WORDS[g]

const DESIGN_WORDS: Readonly<Record<Design, string>> = {
  rct: 'Randomized trial',
  'meta-analysis': 'Meta-analysis',
  'systematic-review': 'Systematic review',
  cohort: 'Cohort study',
  'case-control': 'Case-control study',
  'cross-sectional': 'Cross-sectional study',
  'diagnostic-accuracy': 'Measurement study (reliability or accuracy)',
  'case-series': 'Case series',
  'narrative-review': 'Narrative review',
  'expert-opinion': 'Expert consensus or opinion',
  guideline: 'Clinical practice guideline',
}
export const designWords = (d: Design) => DESIGN_WORDS[d]

/**
 * The rules the Program screen's Evidence view lists, in its order. The measures Progress shows
 * (the load comparison, session RPE, KOOS) are not rules of the program: they get no heading here
 * and show on Progress, beside what they are about (PROGRAM-QUESTIONS 278).
 */
type ProgramRule = Extract<AppRule, 'pain-monitoring' | 'criteria-progression' | 'deload' | 'warm-up'>
const RULE_HEADINGS: Readonly<Record<ProgramRule, string>> = {
  'pain-monitoring': 'Pain monitoring (clean, hold, back-off)',
  'criteria-progression': 'Gates, not dates',
  deload: 'Deload weeks',
  'warm-up': 'Warm-up',
}
const RULE_ORDER: readonly ProgramRule[] = ['pain-monitoring', 'criteria-progression', 'deload', 'warm-up']

export const populationWords = (e: Pick<EvidenceEntry, 'population'>) => `Studied: ${e.population.replace(/\.$/, '')}.`

export function indirectWords(e: Pick<EvidenceEntry, 'indirect'>): string | null {
  return e.indirect ? 'Indirect for your knee (not a non-operative multi-ligament sprain, or a different outcome), which costs one GRADE level unless it is already very low.' : null
}

/**
 * The same line said once for a whole list, where every study in it is indirect: on Progress the
 * critiques are open in every state, and a copy of one sentence under each would be most of the list.
 */
export const ALL_INDIRECT = 'Each is indirect for your knee (not a non-operative multi-ligament sprain, or a different outcome), which costs one GRADE level unless it is already very low.'

const READ_MARKS: Readonly<Record<EvidenceEntry['read'], string | null>> = {
  'full-text': null,
  'abstract-only': '(abstract only)',
  'title-only': '(title only: the record has no abstract)',
}
/** How much of the paper the takeaway rests on, when it is less than the whole text. */
export const readWords = (e: Pick<EvidenceEntry, 'read'>) => READ_MARKS[e.read]

export const countWords = (n: number) => (n === 0 ? 'No study listed yet' : n === 1 ? '1 study' : `${n} studies`)
export const toggleWords = (open: boolean, n: number) => (open ? 'Hide studies' : `Show ${countWords(n)}`)

/**
 * "Silbernagel et al., 2007": the first author's name up to their initials (kept whole when it has
 * none, as a group author has), "et al." when more names follow.
 */
export function shortCite(e: Pick<EvidenceEntry, 'authors' | 'year'>): string {
  const list = e.authors.trim().replace(/\.$/, '')
  const first = (list.split(', ')[0] ?? list).trim()
  const tokens = first.split(' ')
  const last = tokens[tokens.length - 1] ?? ''
  const name = tokens.length > 1 && /^[A-Z][A-Z-]{0,4}$/.test(last) ? tokens.slice(0, -1).join(' ') : first
  const more = list.includes(', ') || list.endsWith('et al')
  return `${name}${more ? ' et al.' : ''}, ${e.year}`
}

/**
 * The short citations of papers shown together, by entry id. Two that would read the same (three
 * of the load warning's critiques are "Impellizzeri et al., 2020") take a letter after the year,
 * in the order the list shows them, so each grade line and each link's name says which paper it is.
 */
export function citesFor(entries: readonly Pick<EvidenceEntry, 'id' | 'authors' | 'year'>[]): Map<string, string> {
  const unique = entries.filter((e, i) => entries.findIndex((x) => x.id === e.id) === i)
  const sharing = (cite: string) => unique.filter((e) => shortCite(e) === cite)
  return new Map(
    unique.map((e) => {
      const cite = shortCite(e)
      const same = sharing(cite)
      return [e.id, same.length < 2 ? cite : `${cite}${String.fromCharCode(97 + same.findIndex((x) => x.id === e.id))}`] as const
    }),
  )
}

export function citationLine(e: Pick<EvidenceEntry, 'authors' | 'title' | 'journal' | 'year'>): string {
  const title = /[.?!]$/.test(e.title.trim()) ? e.title.trim() : `${e.title.trim()}.`
  return `${e.authors.trim().replace(/\.$/, '')}. ${title} ${e.journal}, ${e.year}.`
}

/** doi.org link, each path segment encoded: old SICI DOIs carry < > ; # ? that would break the URL raw. */
export function doiHref(doi: string): string {
  return `https://doi.org/${doi.split('/').map(encodeURIComponent).join('/')}`
}

export interface LinkView {
  label: 'DOI' | 'PubMed' | 'Europe PMC'
  href: string
}

/** Built from the ids, never stored, so a host can't be mistyped in the data. */
export function linksFor(e: Pick<EvidenceEntry, 'doi' | 'pmid'>): LinkView[] {
  return [
    ...(e.doi === undefined ? [] : [{ label: 'DOI' as const, href: doiHref(e.doi) }]),
    { label: 'PubMed', href: `https://pubmed.ncbi.nlm.nih.gov/${e.pmid}/` },
    { label: 'Europe PMC', href: `https://europepmc.org/article/MED/${e.pmid}` },
  ]
}

export interface EntryView {
  id: string
  title: string
  citation: string
  cite: string
  /** "Randomized trial · Low certainty (GRADE)". */
  kindLine: string
  /** Gates’ line: "Sprague et al., 2021, Randomized trial: Low certainty (GRADE)." */
  gateLine: string
  population: string
  indirect: string | null
  takeaway: string
  /** "(abstract only)" or "(title only: …)" after the takeaway; null when the full text was read. */
  readMark: string | null
  graded: string
  links: (LinkView & { ariaLabel: string })[]
}

/** `cite` is the entry's short citation, or the lettered one `citesFor` gave it among the papers it shows with. */
export function entryView(e: EvidenceEntry, cite: string = shortCite(e)): EntryView {
  return {
    id: e.id,
    title: e.title,
    citation: citationLine(e),
    cite,
    kindLine: `${designWords(e.design)} · ${gradeWords(e.grade)}`,
    gateLine: `${cite}, ${designWords(e.design)}: ${gradeWords(e.grade)}.`,
    population: populationWords(e),
    indirect: indirectWords(e),
    takeaway: e.takeaway,
    readMark: readWords(e),
    graded: `How it was graded: ${e.gradeBasis}`,
    links: linksFor(e).map((l) => ({ ...l, ariaLabel: `${l.label}: ${cite}, opens in the browser` })),
  }
}

/** The patterns of the exercises on the current phase's templates: the whole phase, not this week; none in Phase 4. */
export function phasePatterns(settings: Settings): Pattern[] {
  const byId = new Map(PROGRAM.exercises.map((e) => [e.id, e.pattern]))
  const present = new Set(currentTemplates(settings).flatMap((t) => t.slots.map((s) => byId.get(s.exerciseId))))
  return Pattern.options.filter((p) => present.has(p))
}

export interface GroupView {
  id: string
  heading: string
  countWords: string
  entries: EntryView[]
}

export interface SectionView {
  id: string
  heading: string
  count: number
  countWords: string
  /** The section's studies; empty for the rules section, whose studies sit in its groups. */
  entries: EntryView[]
  groups: GroupView[]
}

export type EvidenceView = { kind: 'error'; words: string } | { kind: 'ok'; sections: SectionView[]; patternsNote: string | null; footer: string[] }

const section = (id: string, heading: string, entries: readonly EvidenceEntry[]): SectionView => ({
  id,
  heading,
  count: entries.length,
  countWords: countWords(entries.length),
  entries: entries.map((e) => entryView(e)),
  groups: [],
})

/** The phase, then the rules the app runs on, then each pattern in the enum's order. */
export function evidenceView(phase: number, patterns: readonly Pattern[], loaded: Loaded = getEvidence()): EvidenceView {
  if (loaded.kind === 'error') return { kind: 'error', words: `The evidence list didn’t load (${loaded.error}). Nothing the app prescribes depends on it.` }
  const ev = loaded.evidence
  const name = PROGRAM.phases.find((p) => p.number === phase)?.name
  const groups = RULE_ORDER.map((rule) => {
    const entries = entriesForRule(ev, rule)
    return { id: `rule-${rule}`, heading: RULE_HEADINGS[rule], countWords: countWords(entries.length), entries: entries.map((e) => entryView(e)) }
  })
  const ruleCount = new Set(RULE_ORDER.flatMap((rule) => entriesForRule(ev, rule).map((e) => e.id))).size
  const sections: SectionView[] = [
    section(`phase-${phase}`, name ? `Phase ${phase} · ${name}` : `Phase ${phase}`, entriesForPhase(ev, phase)),
    { id: 'rules', heading: 'Rules the app runs on', count: ruleCount, countWords: countWords(ruleCount), entries: [], groups },
    ...Pattern.options.filter((p) => patterns.includes(p)).map((p) => section(p, patternWords(p), entriesForPattern(ev, p))),
  ]
  return {
    kind: 'ok',
    sections,
    patternsNote: patterns.length === 0 ? PHASE_4_PATTERNS : null,
    footer: [ATTRIBUTION, `Curated by hand on ${shortDate(ev.curatedOn)} from searches saved with the app.`, OPENS_OUTSIDE],
  }
}

/** A gate item's "Why this test": the sentence and its citations, or null where no study is listed (PROGRAM-QUESTIONS 197). */
export function rationaleView(itemId: string, loaded: Loaded = getEvidence()): { why: string; citations: EntryView[] } | null {
  if (loaded.kind === 'error') return null
  const r = rationaleFor(loaded.evidence, itemId)
  if (r === null) return null
  const cites = citesFor(r.entries)
  return { why: r.why, citations: r.entries.map((e) => entryView(e, cites.get(e.id))) }
}

/** The lines under the checklist: the attribution once any item has a rationale, and the note when some don't. */
export function gateEvidenceLines(itemIds: readonly string[], loaded: Loaded = getEvidence()): string[] {
  const has = itemIds.map((id) => rationaleView(id, loaded) !== null)
  if (!has.some(Boolean)) return []
  return has.every(Boolean) ? [ATTRIBUTION] : [ATTRIBUTION, NO_RATIONALE_NOTE]
}

// ---------------------------------------------------------------------------------------------
// Progress: the published critiques of a measure's method, and the studies behind it
// (Shawn's Nov 17 decision 3: "yes published critiques should always show"; PROGRAM-QUESTIONS 277)
// ---------------------------------------------------------------------------------------------

/** The measures on Progress that carry studies. */
export type ProgressTopic = 'training-load' | 'koos'

export const CRITIQUES_HEADING = 'Published critiques'
/**
 * Said under the load warning even when the list can't be read or lists no critique: the method is
 * contested whether or not this build can show by whom, so the warning never stands without it.
 */
export const CONTESTED = 'The acute:chronic workload ratio behind this warning is contested in published research.'
/** The same for KOOS, said with its scores (PROGRAM-QUESTIONS 278c). */
export const KOOS_CONTESTED = 'The KOOS is contested in published research.'
export const CRITIQUES_NOT_LISTED = 'The critiques aren’t listed in this build. That is a fault in the list, not a finding.'
export const listProblemWords = (error: string) => `The list of studies didn’t load (${error}). Nothing the app prescribes depends on it.`

/**
 * What a measure shows. `contested` is the sentence it falls back to when the list can't be read or
 * lists no critique of it: both measures have published critiques, so both have one. `groups` name
 * the rules whose studies sit behind the one toggle, in order; a study carried by two shows in the first.
 */
const TOPICS: Readonly<Record<ProgressTopic, { rule: AppRule; heading: string; contested: string; groups: readonly { id: string; rule: AppRule; heading: string }[] }>> = {
  'training-load': {
    rule: 'training-load',
    heading: 'Studies behind the training load',
    contested: CONTESTED,
    groups: [
      { id: 'studies-load-comparison', rule: 'training-load', heading: 'The recent rate against the longer one' },
      { id: 'studies-session-rpe', rule: 'session-rpe', heading: 'Session RPE, the effort number each load is built from' },
    ],
  },
  koos: { rule: 'koos', heading: 'Studies behind KOOS', contested: KOOS_CONTESTED, groups: [] },
}

export interface RuleEvidenceView {
  /** The sentence that always shows with the measure: the list's own, or the fixed one when the list can't give it. */
  says: string
  critiquesHeading: string
  /** The papers that dispute the method, open on screen in every state. */
  critiques: EntryView[]
  /**
   * The indirect line, said once above the critiques when every one of them carries it (their own
   * `indirect` is then null, so it isn't printed under each); null when they differ or there is one.
   */
  critiquesIndirect: string | null
  /** Why the critiques or the studies can't be shown, in words; null when they can. */
  problem: string | null
  /** The other studies, behind one toggle; null when the list didn't load. */
  studies: SectionView | null
  footer: string[]
}

/**
 * A measure's critiques and studies for Progress. It takes the topic and the bundled list, and
 * nothing else: no load, warning, week or mode reaches it, so what it shows can't depend on them.
 */
export function ruleEvidenceView(topic: ProgressTopic, loaded: Loaded = getEvidence()): RuleEvidenceView {
  const cfg = TOPICS[topic]
  if (loaded.kind === 'error') {
    return { says: cfg.contested, critiquesHeading: CRITIQUES_HEADING, critiques: [], critiquesIndirect: null, problem: listProblemWords(loaded.error), studies: null, footer: [] }
  }
  const ev = loaded.evidence
  const critiques = critiquesFor(ev, cfg.rule)
  const disputing = critiques?.entries ?? []
  const shown = new Set(disputing.map((e) => e.id))
  const fresh = (rule: AppRule) => {
    const entries = studiesFor(ev, rule).filter((e) => !shown.has(e.id))
    for (const e of entries) shown.add(e.id)
    return entries
  }
  const grouped = cfg.groups.map((g) => ({ ...g, entries: fresh(g.rule) }))
  const flat = cfg.groups.length === 0 ? fresh(cfg.rule) : []
  // One section, one set of names: papers that share a short citation are lettered across all of it.
  const cites = citesFor([...disputing, ...grouped.flatMap((g) => g.entries), ...flat])
  const view = (e: EvidenceEntry) => entryView(e, cites.get(e.id))
  const listed = disputing.map(view)
  const allIndirect = listed.length > 1 && listed.every((c) => c.indirect !== null)
  const groups = grouped.map((g) => ({ id: g.id, heading: g.heading, countWords: countWords(g.entries.length), entries: g.entries.map(view) }))
  const count = flat.length + groups.reduce((n, g) => n + g.entries.length, 0)
  return {
    says: critiques?.says ?? cfg.contested,
    critiquesHeading: CRITIQUES_HEADING,
    critiques: allIndirect ? listed.map((c) => ({ ...c, indirect: null })) : listed,
    critiquesIndirect: allIndirect ? ALL_INDIRECT : null,
    problem: critiques === null ? CRITIQUES_NOT_LISTED : null,
    studies: { id: `studies-${topic}`, heading: cfg.heading, count, countWords: countWords(count), entries: flat.map(view), groups },
    footer: [ATTRIBUTION, OPENS_OUTSIDE],
  }
}
