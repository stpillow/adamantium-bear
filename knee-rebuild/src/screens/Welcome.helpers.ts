import { z } from 'zod'
import { FIRST_RUN_STEPS, type FirstRunStep } from '../app/router.ts'
import { comingMonday, daysBetween, weekOf } from '../rules/calendar.ts'
import type { ModeReason } from '../rules/engineMode.ts'
import { newLocation } from '../rules/locations.ts'
import type { OnboardingState } from '../rules/onboarding.ts'
import { DEFAULT_KIT, EquipmentId, KnownTimeZone, Location, PLANET_FITNESS_LOCATION_ID, Side, type Equipment, type IsoDate, type Program } from '../schema/index.ts'
import { DEFAULT_START, RACK_UNPICKED, nameCheck } from './LocationEditor.helpers.ts'
import { checkStartDate, dateWords, sideWords, zoneWords } from './Settings.helpers.ts'

/*
 * First run (M-U1, `#/welcome`; PROGRAM-QUESTIONS 207, 208): the answers as they are typed, what
 * each step needs before Next, the step a link may open, and every line it shows. Which date is
 * the coming Monday, what week today is and whether a date is a Monday come from src/rules; the
 * gym's name and the start date are checked by the same helpers the location editor and Settings use.
 */

export type { FirstRunStep }
export { FIRST_RUN_STEPS }

/** The home gym's name until it is changed: neutral, never Shawn's club (PROGRAM-QUESTIONS 208, 211). */
export const DEFAULT_GYM_NAME = 'Home gym'

/** First run's answers as they stand, each with the default the step shows until it is changed. */
export interface FirstRunDraft {
  /** No default: a guess would load the wrong leg. */
  injuredSide: Side | null
  /** The date input's value, checked at Next (`checkStartDate`). */
  startDate: string
  /** Whether the start date was picked; until it is, a change of zone moves it to that zone's coming Monday. */
  startTouched: boolean
  /** The gym's name as typed, checked at Next (`nameCheck`). */
  gymName: string
  /** The home gym as it will be saved: where its list starts, its rack and what it has (the location editor's own row). */
  home: Location
  /** Whether the rack was picked, None included: until it is, home.dumbbellMaxLb's 0 is no answer. */
  rackPicked: boolean
  /** Whether a mark was made on What it has; until one is, a new list start rebuilds the list without asking. */
  equipmentTouched: boolean
  kit: EquipmentId[]
  zone: string
  /** The steps passed with Next: a default counts as answered only once its step was shown. */
  seen: FirstRunStep[]
}

/** What first run is built from: the program's lists and today, in the zone the phone proposes. */
export type FirstRunLists = Pick<Program, 'planetFitness' | 'equipmentListVersion'>

/** A fresh draft: no side, the coming Monday, a gym named "Home gym" from Planet Fitness's list with no rack picked yet, program.md's bag, the phone's zone. */
export function newFirstRunDraft(today: IsoDate, zone: string, lists: FirstRunLists): FirstRunDraft {
  return {
    injuredSide: null,
    startDate: comingMonday(today),
    startTouched: false,
    gymName: DEFAULT_GYM_NAME,
    home: newLocation(PLANET_FITNESS_LOCATION_ID, { name: DEFAULT_GYM_NAME, startedFrom: DEFAULT_START, dumbbellMaxLb: 0, createdOn: today }, lists),
    rackPicked: false,
    equipmentTouched: false,
    kit: [...DEFAULT_KIT],
    zone,
    seen: [],
  }
}

/** The draft as local storage holds it. `home.name` stays the default until Start, so `Location` parses while `gymName` is empty. */
const KeptDraft = z.object({
  injuredSide: Side.nullable(),
  startDate: z.string(),
  startTouched: z.boolean(),
  gymName: z.string(),
  home: Location,
  rackPicked: z.boolean(),
  equipmentTouched: z.boolean(),
  kit: z.array(EquipmentId),
  zone: KnownTimeZone,
  seen: z.array(z.enum(FIRST_RUN_STEPS)),
})

/**
 * A kept draft read back after a reload, or null (malformed, or made from another equipment list):
 * then setup starts over. `todayFor` gives today in the draft's own zone. A start date nobody picked
 * that is no longer the coming Monday moves to it, and its step is shown again.
 */
export function readFirstRunDraft(raw: string, todayFor: (zone: string) => IsoDate, lists: FirstRunLists & Pick<Program, 'equipment'>): FirstRunDraft | null {
  let parsed: ReturnType<typeof KeptDraft.safeParse>
  try {
    parsed = KeptDraft.safeParse(JSON.parse(raw))
  } catch {
    return null
  }
  if (!parsed.success) return null
  const draft = parsed.data
  const { home, kit } = draft
  const known = new Set(lists.equipment.map((e) => e.id))
  if (home.id !== PLANET_FITNESS_LOCATION_ID || home.archived || home.listVersion !== lists.equipmentListVersion) return null
  if (![...home.present, ...kit].every((id) => known.has(id))) return null
  const today = todayFor(draft.zone)
  const read = { ...draft, home: { ...home, createdOn: today } }
  const monday = comingMonday(today)
  if (read.startTouched || read.startDate === monday) return read
  return { ...read, startDate: monday, seen: read.seen.filter((s) => s !== 'start') }
}

/** The first screen's button when a draft is kept: "Go on from step 4 of 6: What it has". */
export function resumeWords(step: FirstRunStep): string {
  return `Go on from step ${FIRST_RUN_STEPS.indexOf(step) + 1} of ${FIRST_RUN_STEPS.length}: ${STEPS[step].title}`
}

export const RESUME_NOTE = 'Your answers so far are kept on this phone. Nothing starts until you tap Start the program on the last step.'

/** A new zone: the start date follows to that zone's coming Monday unless it was picked. */
export function withZone(draft: FirstRunDraft, zone: string, todayThere: IsoDate): FirstRunDraft {
  return { ...draft, zone, ...(draft.startTouched ? {} : { startDate: comingMonday(todayThere) }) }
}

/** The list start to confirm starting over with, or null: nothing to ask when it is the one already picked, or no marks were made on it. */
export function startOverAsk(draft: FirstRunDraft, startedFrom: Location['startedFrom']): Location['startedFrom'] | null {
  return startedFrom !== draft.home.startedFrom && draft.equipmentTouched ? startedFrom : null
}

/** A new list start: the gym's list as `newLocation` builds it from that start, its name, rack and day kept; any marks made on What it has go. The rebuilt list hasn't been shown, so What it has is asked again. */
export function withListStart(draft: FirstRunDraft, startedFrom: Location['startedFrom'], lists: FirstRunLists): FirstRunDraft {
  const { name, dumbbellMaxLb, createdOn } = draft.home
  return { ...draft, home: newLocation(PLANET_FITNESS_LOCATION_ID, { name, startedFrom, dumbbellMaxLb, createdOn }, lists), equipmentTouched: false, seen: draft.seen.filter((s) => s !== 'equipment') }
}

export { RACK_UNPICKED }

/** A rack picked, None (0) included. */
export function withRack(draft: FirstRunDraft, lb: number): FirstRunDraft {
  return { ...draft, rackPicked: true, home: { ...draft.home, dumbbellMaxLb: lb } }
}

/** Why a step can't be left with Next, in words; null when it can. */
export function stepProblem(draft: FirstRunDraft, step: FirstRunStep, locations: readonly Pick<Location, 'id' | 'name' | 'archived'>[] = []): string | null {
  switch (step) {
    case 'side':
      return draft.injuredSide === null ? 'Pick the injured knee to go on. There’s no default: a guess would load the wrong leg.' : null
    case 'start': {
      const check = checkStartDate(draft.startDate)
      return check.ok ? null : check.message
    }
    case 'gym': {
      const check = nameCheck(draft.gymName, locations, PLANET_FITNESS_LOCATION_ID)
      if (!check.ok) return check.message
      // A stored home gym is kept as it is, so its rack is not asked.
      return !draft.rackPicked && !locations.some((l) => l.id === PLANET_FITNESS_LOCATION_ID) ? RACK_UNPICKED : null
    }
    case 'equipment':
    case 'ready':
      return null
    case 'time':
      return KnownTimeZone.safeParse(draft.zone).success ? null : 'Pick a time zone this phone knows.'
  }
}

/** Every step's problem, in order; empty when the draft can be saved. */
export function firstRunProblems(draft: FirstRunDraft, locations: readonly Pick<Location, 'id' | 'name' | 'archived'>[] = []): { step: FirstRunStep; problem: string }[] {
  return FIRST_RUN_STEPS.flatMap((step) => {
    const problem = stepProblem(draft, step, locations)
    return problem === null ? [] : [{ step, problem }]
  })
}

/** The first step not yet passed with Next, or with a problem; Ready once every one has been. A link to a later step opens this one. */
export function firstIncompleteStep(draft: FirstRunDraft, locations: readonly Pick<Location, 'id' | 'name' | 'archived'>[] = []): FirstRunStep {
  return FIRST_RUN_STEPS.find((step) => step !== 'ready' && (!draft.seen.includes(step) || stepProblem(draft, step, locations) !== null)) ?? 'ready'
}

/** The step a link asks for, or the first one not yet answered when it is further on. */
export function stepToShow(asked: FirstRunStep, draft: FirstRunDraft, locations: readonly Pick<Location, 'id' | 'name' | 'archived'>[] = []): FirstRunStep {
  const allowed = firstIncompleteStep(draft, locations)
  return FIRST_RUN_STEPS.indexOf(asked) <= FIRST_RUN_STEPS.indexOf(allowed) ? asked : allowed
}

export const DONE_WORDS = 'Done: back to the check'

/** Whether this step was opened by Change on Ready: Ready lies under it in history and every step was passed. */
export function openedFromReady(step: FirstRunStep, draft: FirstRunDraft, readyBelow: boolean): boolean {
  return readyBelow && step !== 'ready' && FIRST_RUN_STEPS.every((s) => s === 'ready' || draft.seen.includes(s))
}

/** The step after this one, for Next; null after Ready. */
export function nextStep(step: FirstRunStep): FirstRunStep | null {
  return FIRST_RUN_STEPS[FIRST_RUN_STEPS.indexOf(step) + 1] ?? null
}

const STEPS: Record<FirstRunStep, { title: string; lead: string; next: string }> = {
  side: { title: 'Injured side', lead: 'The side the program rehabs.', next: 'Next: start date' },
  start: { title: 'Start date', lead: 'Week 1 starts on a Monday.', next: 'Next: home gym' },
  gym: { title: 'Home gym', lead: 'Where you train most. More gyms go under Where you train later.', next: 'Next: what it has' },
  equipment: { title: 'What it has', lead: 'Tick what’s there; it decides the swaps.', next: 'Next: time zone' },
  time: { title: 'Time zone', lead: 'Today’s date and every week boundary are counted in it.', next: 'Next: check it' },
  ready: { title: 'Ready', lead: 'Check it, then Today.', next: 'Start the program' },
}

/** A step's title, its lead ("Step 2 of 6 · Week 1 starts on a Monday."), and its Next button's words. */
export function stepWords(step: FirstRunStep): { title: string; lead: string; next: string } {
  const { title, lead, next } = STEPS[step]
  return { title, lead: `Step ${FIRST_RUN_STEPS.indexOf(step) + 1} of ${FIRST_RUN_STEPS.length} · ${lead}`, next }
}

/** "Use Monday Nov 9 (the coming Monday)", or "(today)" on a Monday. */
export function comingMondayWords(today: IsoDate): string {
  const monday = comingMonday(today)
  return `Use ${dateWords(monday)} (${monday === today ? 'today' : 'the coming Monday'})`
}

/** "Monday Nov 2, 2026; today is in week 1." or "Monday Nov 9, 2026; it starts in 6 days." */
export function startLine(start: IsoDate, today: IsoDate): string {
  const week = weekOf(today, start)
  const when = week >= 1 ? `today is in week ${week}` : daysBetween(today, start) === 1 ? 'it starts tomorrow' : `it starts in ${daysBetween(today, start)} days`
  return `${dateWords(start)}, ${start.slice(0, 4)}; ${when}.`
}

/** "Planet Fitness, 31 items, dumbbells to 80 lb." */
export function gymLine(home: Pick<Location, 'name' | 'present' | 'dumbbellMaxLb'>): string {
  const items = home.present.length === 1 ? '1 item' : `${home.present.length} items`
  const rack = home.dumbbellMaxLb > 0 ? `dumbbells to ${home.dumbbellMaxLb} lb` : 'no dumbbells'
  return `${home.name}, ${items}, ${rack}.`
}

function andList(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`
}

/** The bag in words, by program.md's names in lower case: "cable ankle strap and mini loop band"; "nothing". */
export function kitWords(kit: readonly EquipmentId[], vocabulary: readonly Pick<Equipment, 'id' | 'name'>[]): string {
  const names = kit.map((id) => vocabulary.find((e) => e.id === id)?.name ?? id).map((name) => `${name.charAt(0).toLowerCase()}${name.slice(1)}`)
  return names.length === 0 ? 'nothing' : andList(names)
}

/**
 * Ready's lines, each with the step its Change opens. A home gym already stored (a phone with data
 * but no settings row) is kept as it is, and said so: first run never writes over it.
 */
export function readyLines(
  draft: FirstRunDraft,
  today: IsoDate,
  vocabulary: readonly Pick<Equipment, 'id' | 'name'>[],
  storedHome: Pick<Location, 'name' | 'present' | 'dumbbellMaxLb'> | null = null,
): { step: FirstRunStep; text: string }[] {
  const start = checkStartDate(draft.startDate)
  const home = { ...draft.home, name: draft.gymName.trim() }
  return [
    { step: 'side', text: draft.injuredSide ? `Injured: the ${sideWords(draft.injuredSide).toLowerCase()}.` : 'Injured: not picked yet.' },
    { step: 'start', text: start.ok ? `Week 1: ${startLine(start.date, today)}` : `Week 1: ${start.message}` },
    { step: 'gym', text: storedHome ? `Home gym: ${gymLine(storedHome).replace(/\.$/, '')}, already on this phone and kept as it is.` : `Home gym: ${gymLine(home)}` },
    { step: 'equipment', text: `You bring: ${kitWords(draft.kit, vocabulary)}.` },
    { step: 'time', text: `Dates in ${zoneWords(draft.zone)}.` },
  ]
}

/** The time zone step's lines: what the phone is set to, and today in the zone picked when that is another. */
export function zoneStepLines(device: string, zone: string, today: IsoDate): string[] {
  if (device === zone) return [`This phone is set to ${zoneWords(device)}. Today there is ${dateWords(today)}.`]
  return [`This phone is set to ${zoneWords(device)}.`, `Picked: ${zoneWords(zone)}. Today there is ${dateWords(today)}.`]
}

/** Why Start the program saved nothing, in words. */
export function startFailedWords(reason: string): string {
  return `Nothing was saved (${reason}); tap again.`
}

export const INSTALL_LABEL = 'Home screen first'

/** An iPhone or iPad browser, before setup: the icon first, since it keeps its own copy. */
export const INSTALL_LINES: readonly string[] = [
  'This page is open in a browser. Before you set up or import, tap Share, then Add to Home Screen, and open the app from its new icon.',
  'The icon keeps its own copy of everything: what you set up or log here won’t show there.',
  'If Share doesn’t list Add to Home Screen, open this page in Safari first. You can still set up here, but iOS may clear what a browser keeps when it goes unused.',
]

/** Only on a fresh phone: one that already holds part of a log is never told to leave it. */
export function showInstall(browser: boolean, state: OnboardingState): boolean {
  return browser && state === 'fresh'
}

/** Shown only on a known signed-out answer; a deployment without accounts, or a phone that hasn't heard yet, says nothing. */
export function inviteNote(reason: ModeReason): string | null {
  return reason === 'signed-out' ? 'Have an invite code? Set up first. Then open More, Settings, and type it under Account.' : null
}

/** First run's first screen: the import's note. */
export const IMPORT_NOTE = 'Moving from another phone? A file from Export JSON brings everything, settings included, and skips these questions.'
