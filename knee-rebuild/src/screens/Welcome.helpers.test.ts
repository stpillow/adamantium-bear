import { describe, expect, it } from 'vitest'
import { program } from '../program/program.ts'
import { withPresent } from '../rules/locations.ts'
import {
  startOverAsk,
  DEFAULT_GYM_NAME,
  DONE_WORDS,
  FIRST_RUN_STEPS,
  IMPORT_NOTE,
  INSTALL_LABEL,
  INSTALL_LINES,
  comingMondayWords,
  firstIncompleteStep,
  firstRunProblems,
  gymLine,
  inviteNote,
  kitWords,
  newFirstRunDraft,
  nextStep,
  openedFromReady,
  readFirstRunDraft,
  readyLines,
  resumeWords,
  showInstall,
  startFailedWords,
  startLine,
  stepProblem,
  stepToShow,
  stepWords,
  withListStart,
  withRack,
  withZone,
  zoneStepLines,
  type FirstRunDraft,
} from './Welcome.helpers.ts'

const TUESDAY = '2026-11-03'
const NY = 'America/New_York'
const LA = 'America/Los_Angeles'
const fresh = () => newFirstRunDraft(TUESDAY, NY, program)
const allSeen = (draft: FirstRunDraft): FirstRunDraft => ({ ...draft, seen: [...FIRST_RUN_STEPS] })

describe('a fresh draft: neutral defaults, never Shawn’s (PROGRAM-QUESTIONS 208)', () => {
  it('has no side, the coming Monday, a gym named Home gym from Planet Fitness’s list with no dumbbells, program.md’s bag and the phone’s zone', () => {
    const draft = fresh()
    expect(draft).toMatchObject({ injuredSide: null, startDate: '2026-11-09', startTouched: false, gymName: 'Home gym', rackPicked: false, equipmentTouched: false, kit: ['ankle-strap', 'mini-band'], zone: NY, seen: [] })
    expect(draft.home).toMatchObject({ id: 'planet-fitness', name: DEFAULT_GYM_NAME, startedFrom: 'planet-fitness', dumbbellMaxLb: 0, createdOn: TUESDAY, archived: false })
    expect(draft.home.present).toEqual(program.planetFitness)
    expect(draft.home.present).not.toContain('leg-press-45')
  })
  it('on a Monday the coming Monday is today', () => {
    expect(newFirstRunDraft('2026-11-09', NY, program).startDate).toBe('2026-11-09')
    expect(comingMondayWords('2026-11-09')).toBe('Use Monday Nov 9 (today)')
    expect(comingMondayWords(TUESDAY)).toBe('Use Monday Nov 9 (the coming Monday)')
  })
})

describe('defaults that follow other answers', () => {
  it('a new zone moves an untouched start to that zone’s coming Monday, and leaves a picked one', () => {
    // Monday Nov 2 in Los Angeles while it is Tuesday Nov 3 in New York.
    expect(withZone(fresh(), LA, '2026-11-02')).toMatchObject({ zone: LA, startDate: '2026-11-02' })
    expect(withZone({ ...fresh(), startDate: '2026-11-16', startTouched: true }, LA, '2026-11-02')).toMatchObject({ zone: LA, startDate: '2026-11-16' })
  })
  it('a new list start rebuilds the list, keeping the name, rack and day, and clears the marks', () => {
    const marked = { ...fresh(), home: withPresent({ ...fresh().home, dumbbellMaxLb: 50 }, 'leg-press-45', true), rackPicked: true, equipmentTouched: true }
    const empty = withListStart(marked, 'empty', program)
    expect(empty.home).toMatchObject({ startedFrom: 'empty', present: [], dumbbellMaxLb: 50, createdOn: TUESDAY })
    expect(empty.equipmentTouched).toBe(false)
    expect(empty.rackPicked).toBe(true)
    expect(withListStart(empty, 'planet-fitness', program).home.present).toEqual(program.planetFitness)
    // Asked before the marks go; going back to the list they were made on, or having none, asks nothing.
    expect(startOverAsk(marked, 'empty')).toBe('empty')
    expect(startOverAsk(marked, 'planet-fitness')).toBeNull()
    expect(startOverAsk({ ...marked, equipmentTouched: false }, 'empty')).toBeNull()
  })
})

describe('each step’s Next: only the side has no default, and nothing is left empty', () => {
  it('the side must be picked', () => {
    expect(stepProblem(fresh(), 'side')).toBe('Pick the injured knee to go on. There’s no default: a guess would load the wrong leg.')
    expect(stepProblem({ ...fresh(), injuredSide: 'left' }, 'side')).toBeNull()
  })
  it('the start date must be a Monday, and may be any Monday, past or future', () => {
    expect(stepProblem({ ...fresh(), startDate: '' }, 'start')).toBe('Pick a date. Week 1 starts on it, and the deload weeks hang off it.')
    expect(stepProblem({ ...fresh(), startDate: '2026-11-03' }, 'start')).toContain('is not a Monday')
    expect(stepProblem({ ...fresh(), startDate: '2026-10-05' }, 'start')).toBeNull()
    expect(stepProblem({ ...fresh(), startDate: '2027-03-01' }, 'start')).toBeNull()
  })
  it('the gym needs a name the location editor would take, and not another stored gym’s', () => {
    expect(stepProblem({ ...fresh(), gymName: '  ' }, 'gym')).toBe('A gym needs a name: type the one you will look for on Today.')
    expect(stepProblem({ ...fresh(), gymName: 'x'.repeat(61) }, 'gym')).toContain('fits in 60')
    expect(stepProblem({ ...fresh(), gymName: 'Hotel' }, 'gym', [{ id: 'loc-1', name: 'Hotel', archived: false }])).toBe('Hotel already has that name. Pick one Today can tell apart.')
    // The stored home gym's own name is not "taken".
    expect(stepProblem({ ...fresh(), gymName: 'Garage' }, 'gym', [{ id: 'planet-fitness', name: 'Garage', archived: false }])).toBeNull()
  })
  it('the rack must be picked, and None is an answer', () => {
    const unpicked = 'Pick the heaviest dumbbell this gym has, or None.'
    expect(stepProblem(fresh(), 'gym')).toBe(unpicked)
    expect(stepProblem({ ...fresh(), rackPicked: true }, 'gym')).toBeNull()
    // The name is checked before the rack.
    expect(stepProblem({ ...fresh(), gymName: '  ' }, 'gym')).toBe('A gym needs a name: type the one you will look for on Today.')
    // A stored home gym is kept, so its rack is not asked.
    expect(stepProblem(fresh(), 'gym', [{ id: 'planet-fitness', name: 'Old gym', archived: false }])).toBeNull()
    expect(stepProblem(fresh(), 'gym', [{ id: 'loc-1', name: 'Hotel', archived: false }])).toBe(unpicked)
  })
  it('picking a rack, None included, marks it answered', () => {
    expect(withRack(fresh(), 0)).toMatchObject({ rackPicked: true, home: { dumbbellMaxLb: 0 } })
    expect(withRack(fresh(), 80)).toMatchObject({ rackPicked: true, home: { dumbbellMaxLb: 80 } })
  })
  it('the zone must be one this phone knows', () => {
    expect(stepProblem({ ...fresh(), zone: 'Not/AZone' }, 'time')).toBe('Pick a time zone this phone knows.')
    expect(stepProblem({ ...fresh(), zone: 'UTC' }, 'time')).toBeNull()
  })
  it('what it has and Ready ask nothing', () => {
    expect(stepProblem({ ...fresh(), home: { ...fresh().home, present: [] }, kit: [] }, 'equipment')).toBeNull()
    expect(stepProblem(fresh(), 'ready')).toBeNull()
  })
  it('lists every problem in step order', () => {
    expect(firstRunProblems({ ...fresh(), gymName: '' }).map((p) => p.step)).toEqual(['side', 'gym'])
    expect(firstRunProblems({ ...fresh(), injuredSide: 'right', rackPicked: true })).toEqual([])
  })
})

describe('which step a link opens: a default counts only once its step was shown', () => {
  it('opens the first step not passed with Next, however far on the link points', () => {
    expect(firstIncompleteStep(fresh())).toBe('side')
    expect(stepToShow('ready', fresh())).toBe('side')
    expect(stepToShow('time', { ...fresh(), injuredSide: 'right', seen: ['side', 'start'] })).toBe('gym')
    expect(stepToShow('start', { ...fresh(), injuredSide: 'right', seen: ['side', 'start'] })).toBe('start')
    expect(firstIncompleteStep(allSeen({ ...fresh(), injuredSide: 'right', rackPicked: true }))).toBe('ready')
    // A step passed once and then broken again (an emptied name) is the one to fix.
    expect(firstIncompleteStep(allSeen({ ...fresh(), injuredSide: 'right', gymName: '' }))).toBe('gym')
  })
  it('steps go in order', () => {
    expect(nextStep('side')).toBe('start')
    expect(nextStep('time')).toBe('ready')
    expect(nextStep('ready')).toBeNull()
  })
  it('each step says which of six it is', () => {
    expect(stepWords('side')).toEqual({ title: 'Injured side', lead: 'Step 1 of 6 · The side the program rehabs.', next: 'Next: start date' })
    expect(stepWords('time').lead).toBe('Step 5 of 6 · Today’s date and every week boundary are counted in it.')
    expect(stepWords('ready')).toEqual({ title: 'Ready', lead: 'Step 6 of 6 · Check it, then Today.', next: 'Start the program' })
  })
})

describe('a step opened by Change on Ready goes straight back to it', () => {
  const done = () => allSeen({ ...fresh(), injuredSide: 'right', rackPicked: true })
  it('only with Ready under it in history and every step passed', () => {
    expect(openedFromReady('gym', done(), true)).toBe(true)
    // Reached by Next, Back, a link or a redirect.
    expect(openedFromReady('gym', done(), false)).toBe(false)
    expect(openedFromReady('ready', done(), true)).toBe(false)
    // History says Ready, but the answers are gone.
    expect(openedFromReady('side', fresh(), true)).toBe(false)
    expect(openedFromReady('gym', { ...done(), seen: done().seen.filter((s) => s !== 'equipment') }, true)).toBe(false)
    // An emptied name: Done then shows the problem on this step.
    expect(openedFromReady('gym', { ...done(), gymName: '' }, true)).toBe(true)
    expect(DONE_WORDS).toBe('Done: back to the check')
  })
  it('after a new list start, What it has is asked again: the rebuilt list wasn’t shown', () => {
    const changed = withListStart(done(), 'empty', program)
    expect(changed.seen).toEqual(FIRST_RUN_STEPS.filter((s) => s !== 'equipment'))
    expect(firstIncompleteStep(changed)).toBe('equipment')
  })
})

describe('Ready’s lines', () => {
  it('Shawn’s answers', () => {
    const draft: FirstRunDraft = {
      ...allSeen(fresh()),
      injuredSide: 'right',
      startDate: '2026-11-02',
      startTouched: true,
      gymName: 'Planet Fitness',
      home: withPresent({ ...fresh().home, name: 'Planet Fitness', dumbbellMaxLb: 80 }, 'leg-press-45', true),
    }
    expect(readyLines(draft, TUESDAY, program.equipment)).toEqual([
      { step: 'side', text: 'Injured: the right knee.' },
      { step: 'start', text: 'Week 1: Monday Nov 2, 2026; today is in week 1.' },
      { step: 'gym', text: 'Home gym: Planet Fitness, 31 items, dumbbells to 80 lb.' },
      { step: 'equipment', text: 'You bring: cable ankle strap and mini loop band.' },
      { step: 'time', text: 'Dates in New York time (America/New_York).' },
    ])
  })
  it('a start ahead, no dumbbells, an empty bag, another zone, and a home gym already stored', () => {
    expect(startLine('2026-11-09', TUESDAY)).toBe('Monday Nov 9, 2026; it starts in 6 days.')
    expect(startLine('2026-11-09', '2026-11-08')).toBe('Monday Nov 9, 2026; it starts tomorrow.')
    expect(gymLine({ name: 'Garage', present: ['flat-bench'], dumbbellMaxLb: 0 })).toBe('Garage, 1 item, no dumbbells.')
    expect(kitWords([], program.equipment)).toBe('nothing')
    const lines = readyLines({ ...fresh(), kit: [], zone: LA }, TUESDAY, program.equipment, { name: 'Old gym', present: [], dumbbellMaxLb: 25 })
    expect(lines.map((l) => l.text)).toEqual([
      'Injured: not picked yet.',
      'Week 1: Monday Nov 9, 2026; it starts in 6 days.',
      'Home gym: Old gym, 0 items, dumbbells to 25 lb, already on this phone and kept as it is.',
      'You bring: nothing.',
      'Dates in Los Angeles time (America/Los_Angeles).',
    ])
  })
  it('says a failed save in words, and the first screen’s import note', () => {
    expect(startFailedWords('QuotaExceededError')).toBe('Nothing was saved (QuotaExceededError); tap again.')
    expect(IMPORT_NOTE).toBe('Moving from another phone? A file from Export JSON brings everything, settings included, and skips these questions.')
  })
})

describe('the time zone step', () => {
  it('says what the phone is set to and today there, and the zone picked when it is another', () => {
    expect(zoneStepLines(LA, LA, '2026-11-02')).toEqual(['This phone is set to Los Angeles time (America/Los_Angeles). Today there is Monday Nov 2.'])
    expect(zoneStepLines(LA, NY, '2026-11-03')).toEqual(['This phone is set to Los Angeles time (America/Los_Angeles).', 'Picked: New York time (America/New_York). Today there is Tuesday Nov 3.'])
  })
})

describe('a kept draft read back', () => {
  const kept = (d: FirstRunDraft) => JSON.stringify(d)
  const on = (day: string) => () => day
  const read = (d: FirstRunDraft, day = TUESDAY) => readFirstRunDraft(kept(d), on(day), program)
  const stale = (): FirstRunDraft => ({ ...fresh(), seen: ['side', 'start', 'gym'] })

  it('comes back as it was typed', () => {
    const draft: FirstRunDraft = {
      ...fresh(),
      injuredSide: 'right',
      startDate: '2026-11-02',
      startTouched: true,
      gymName: 'Garage',
      home: withPresent({ ...fresh().home, dumbbellMaxLb: 80 }, 'leg-press-45', true),
      rackPicked: true,
      equipmentTouched: true,
      seen: ['side', 'start', 'gym'],
    }
    expect(read(draft)).toEqual(draft)
  })
  it('keeps a half-typed name, an emptied date and no side: the steps refuse them, not the reader', () => {
    expect(read({ ...fresh(), gymName: '', startDate: '', startTouched: true })).toMatchObject({ gymName: '', startDate: '' })
    expect(read(fresh())?.injuredSide).toBeNull()
  })
  it('moves an untouched start that has passed to the new coming Monday, and shows that step again', () => {
    const later = read(stale(), '2026-11-12')
    expect(later).toMatchObject({ startDate: '2026-11-16', seen: ['side', 'gym'] })
    expect(later?.home.createdOn).toBe('2026-11-12')
  })
  it('leaves an untouched start still ahead, and a picked one in the past', () => {
    expect(read(stale(), '2026-11-05')).toMatchObject({ startDate: '2026-11-09', seen: ['side', 'start', 'gym'] })
    const picked: FirstRunDraft = { ...stale(), startDate: '2026-11-02', startTouched: true }
    expect(read(picked, '2026-11-12')).toMatchObject({ startDate: '2026-11-02', seen: ['side', 'start', 'gym'] })
  })
  it('refuses anything malformed or out of date', () => {
    const { rackPicked: _, ...noRack } = fresh()
    const bad = [
      'not json',
      '[]',
      '{}',
      JSON.stringify(noRack),
      JSON.stringify({ ...fresh(), seen: ['nope'] }),
      kept({ ...fresh(), zone: 'Not/AZone' }),
      kept({ ...fresh(), home: { ...fresh().home, id: 'loc-1' } }),
      JSON.stringify({ ...fresh(), home: { ...fresh().home, present: ['no-such-item'] } }),
      JSON.stringify({ ...fresh(), kit: ['no-such-item'] }),
      kept({ ...fresh(), home: { ...fresh().home, listVersion: program.equipmentListVersion + 1 } }),
    ]
    for (const raw of bad) expect(readFirstRunDraft(raw, on(TUESDAY), program), raw).toBeNull()
  })
  it('asks today in the draft’s own zone', () => {
    const zones: string[] = []
    readFirstRunDraft(kept({ ...fresh(), zone: LA }), (zone) => (zones.push(zone), TUESDAY), program)
    expect(zones).toEqual([LA])
  })
  it('says where to go on from', () => {
    expect(resumeWords('equipment')).toBe('Go on from step 4 of 6: What it has')
    expect(resumeWords('ready')).toBe('Go on from step 6 of 6: Ready')
  })
})

describe('home screen first, on an iPhone browser', () => {
  it('shows only on a fresh phone in a browser: a phone holding part of a log is never told to leave it', () => {
    expect(showInstall(true, 'fresh')).toBe(true)
    expect(showInstall(true, 'data-without-settings')).toBe(false)
    expect(showInstall(false, 'fresh')).toBe(false)
  })
  it('says why and how', () => {
    expect(INSTALL_LABEL).toBe('Home screen first')
    expect(INSTALL_LINES).toEqual([
      'This page is open in a browser. Before you set up or import, tap Share, then Add to Home Screen, and open the app from its new icon.',
      'The icon keeps its own copy of everything: what you set up or log here won’t show there.',
      'If Share doesn’t list Add to Home Screen, open this page in Safari first. You can still set up here, but iOS may clear what a browser keeps when it goes unused.',
    ])
  })
})

describe('where an invite code goes', () => {
  it('is said only on a known signed-out answer', () => {
    expect(inviteNote('signed-out')).toBe('Have an invite code? Set up first. Then open More, Settings, and type it under Account.')
    for (const reason of ['accounts-off', 'unconfirmed', 'pre-accounts', 'admin', 'tester'] as const) expect(inviteNote(reason), reason).toBeNull()
  })
})
