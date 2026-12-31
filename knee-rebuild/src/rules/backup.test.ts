import { describe, expect, it } from 'vitest'
import appSource from '../App.tsx?raw'
import type { DownPeriod, Location, Settings, TimeZoneSetting } from '../schema/index.ts'
import {
  BACKUP_MAX_BYTES,
  BACKUP_SCHEMA_VERSION,
  BACKUP_TABLES,
  MIGRATIONS,
  OLDEST_SCHEMA_VERSION,
  backupFileName,
  backupFrom,
  backupText,
  buildBackup,
  daysSinceExport,
  exportCover,
  exportDay,
  exportNudge,
  importStamp,
  loggedRange,
  downPeriodsOnImport,
  lastLostOnImport,
  loggedAfterExport,
  lostOnImport,
  migrateForward,
  parseBackup,
  redFlagOnImport,
  settingsOnImport,
  sizeProblem,
  summarize,
  timeZoneImportChange,
  timeZoneOnImport,
  type Backup,
  type BackupTables,
  type StoredContents,
} from './backup.ts'

/*
 * Inline fixtures, not the live seed: these pin the file's shape and the import's checks, whatever
 * program.md holds. Every field of every table is in use somewhere below, M4b's and M5's included.
 */

const settings: Settings = {
  injuredSide: 'right',
  startDate: '2026-11-02',
  dumbbellMax: 75,
  restTimerSeconds: 90,
  painPerSet: true,
  currentPhase: 2,
  phaseEnteredWeek: 4,
  redFlag: { active: false, items: [], clearedOn: '2026-11-20', clearNote: 'PT checked it Nov 19: no block' },
  activeLocationId: 'loc-1',
  kit: ['ankle-strap'],
  lastExportedAt: '2026-11-20T23:00:00.000Z',
}

const home: Location = {
  id: 'planet-fitness',
  name: 'Planet Fitness',
  present: ['seated-leg-press', 'rower'],
  dumbbellMaxLb: 75,
  startedFrom: 'planet-fitness',
  listVersion: 1,
  extras: [],
  markedOff: [],
  createdOn: '2026-11-02',
  archived: false,
}
const hotel: Location = {
  id: 'loc-1',
  name: 'Marriott Downtown',
  present: ['flat-bench'],
  dumbbellMaxLb: 25,
  startedFrom: 'empty',
  listVersion: 1,
  extras: [{ id: 'x-1', text: 'kettlebells to 35', addedOn: '2026-11-10' }],
  markedOff: [{ id: 'flat-bench', on: '2026-11-12' }],
  createdOn: '2026-11-09',
  archived: false,
}
const oldHotel: Location = { ...hotel, id: 'loc-2', name: 'Airport Hilton', extras: [], markedOff: [], createdOn: '2026-11-11', archived: true }

function tables(): BackupTables {
  return {
    workouts: [
      { id: '2026-11-03-p1-a', date: '2026-11-03', templateId: 'p1-a', phase: 1, week: 1, isDeload: false, startedAt: '2026-11-03T11:00:00.000Z', finishedAt: '2026-11-03T12:00:00.000Z', maxPainDuring: 2, sessionRpe: 7, durationMinutes: 52, notes: 'Felt fine', status: 'finished' },
      { id: '2026-11-10-p1-a', date: '2026-11-10', templateId: 'p1-a', phase: 1, week: 2, isDeload: false, startedAt: '2026-11-10T11:00:00.000Z', status: 'in-progress', locationId: 'loc-1' },
    ],
    setLogs: [
      { id: '2026-11-03-p1-a:p1a-1:both:1', workoutId: '2026-11-03-p1-a', slotId: 'p1a-1', exerciseId: 'seated-leg-press', setNumber: 1, side: 'both', load: 90, loadUnit: 'lb', reps: 12, rpe: 7, painDuring: 2, stopped: false, loggedAt: '2026-11-03T11:10:00.000Z' },
      { id: '2026-11-03-p1-a:p1a-2:right:1', workoutId: '2026-11-03-p1-a', slotId: 'p1a-2', exerciseId: 'step-up', setNumber: 1, side: 'right', load: 10, loadUnit: 'lb', reps: 8, painDuring: 6, stopped: true, stopReason: 'sharp-joint-line-pain', heightIn: 6, loggedAt: '2026-11-03T11:20:00.000Z' },
      { id: '2026-11-10-p1-a:p1a-3:both:1', workoutId: '2026-11-10-p1-a', slotId: 'p1a-3', exerciseId: 'db-bench-press', setNumber: 1, side: 'both', load: 25, loadUnit: 'lb', reps: 10, rpe: 6, painDuring: 0, stopped: false, rackCapped: true },
      { id: '2026-11-10-p1-a:p1a-6:left:1', workoutId: '2026-11-10-p1-a', slotId: 'p1a-6', exerciseId: 'single-leg-balance', setNumber: 1, side: 'left', load: 0, loadUnit: 'none', seconds: 30, painDuring: 1, stopped: false, stage: 2 },
      { id: '2026-11-10-p1-a:p1a-7:both:1', workoutId: '2026-11-10-p1-a', slotId: 'p1a-7', exerciseId: 'leg-extension', setNumber: 1, side: 'both', load: 40, loadUnit: 'lb', reps: 12, painDuring: 1, stopped: false, rangeStopDeg: 45 },
    ],
    morningChecks: [
      { id: 'mc-2026-11-04', date: '2026-11-04', appliesTo: { kind: 'workout', id: '2026-11-03-p1-a' }, stiffnessUnder30Min: true, worseThanYesterday: false, visibleSwelling: false, warmth: false, painChangePoints: 0, redFlags: [] },
      { id: 'mc-2026-11-12', date: '2026-11-12', appliesTo: null, stiffnessUnder30Min: false, worseThanYesterday: true, visibleSwelling: false, warmth: true, painChangePoints: 2, redFlags: ['locking'], notes: 'Caught on the stairs “twice”\nthen fine' },
    ],
    runs: [
      { id: 'run-2026-11-02', date: '2026-11-02', type: 'mbr', miles: 3, minutes: 33, effort: 'easy', rpe: 3, avgHr: 150, maxHr: 171, maxPain: 1, strides: true, tempo: false, stravaUrl: 'https://www.strava.com/activities/1', notes: 'Windy' },
      { id: 'run-2026-11-11', date: '2026-11-11', type: 'rower-swap', miles: 0, minutes: 35, effort: 'moderate', maxPain: 1, strides: false, tempo: true, locationId: 'loc-1' },
    ],
    gateTests: [
      { id: 'gt-1', date: '2026-11-13', gate: 1, item: 'hop-single', valueInjured: 56, valueOther: 62, trialsInjured: [50, 56], trialsOther: [60, 62, 61], pass: true, manual: false, notes: 'Shoes on' },
      { id: 'gt-2', date: '2026-11-14', gate: 1, item: 'ortho-sign-off', valueInjured: 1, valueOther: 1, pass: true, manual: true },
    ],
    sessionMoves: [{ id: 'move-1', week: 2, dayA: 'fri', dayB: 'sun' }],
    locations: [home, hotel, oldHotel],
    programOverrides: [
      { slotId: 'p1a-1', cues: ['Feet high on the plate'], editedOn: '2026-11-16' },
      { slotId: 'p1a-2', substitutionIds: ['box-step-up', 'split-squat'], editedOn: '2026-11-17' },
      { slotId: 'p1b-1', cues: ['Slow down'], substitutionIds: [], editedOn: '2026-11-18' },
    ],
    addedSlots: [
      { id: 'added-a1', templateId: 'p1-a', exerciseId: 'db-bench-press', sets: 3, repsMin: 8, repsMax: 10, addedOn: '2026-11-18' },
      { id: 'added-a2', templateId: 'p1-b', exerciseId: 'wall-sit', sets: 2, repsMin: 30, repsMax: 45, addedOn: '2026-11-19' },
    ],
    hrSettings: [{ id: 'heart-rate', maxHr: 190, restingHr: 50 }],
    vo2Readings: [
      { date: '2026-11-07', vo2: 42 },
      { date: '2026-11-14', vo2: 43 },
    ],
    koosEntries: [
      // One complete entry, every one of the 42 items answered, and one with skips (the missing-data rule absorbs them).
      {
        date: '2026-11-15',
        p1: 1, p2: 2, p3: 1, p4: 2, p5: 0, p6: 2, p7: 1, p8: 0, p9: 1,
        sy1: 1, sy2: 2, sy3: 0, sy4: 1, sy5: 1, sy6: 2, sy7: 1,
        a1: 1, a2: 1, a3: 0, a4: 0, a5: 1, a6: 0, a7: 1, a8: 0, a9: 0, a10: 1, a11: 0, a12: 1, a13: 1, a14: 0, a15: 0, a16: 2, a17: 1,
        sp1: 2, sp2: 2, sp3: 3, sp4: 3, sp5: 2,
        q1: 2, q2: 2, q3: 1, q4: 2,
      },
      { date: '2026-11-16', p1: 1, sy2: 2, q1: 1 },
    ],
    aclRsiEntries: [{ date: '2026-11-16', i1: 8, i2: 7, i3: 6, i4: 8, i5: 7, i6: 6, i7: 7, i8: 8, i9: 6, i10: 9, i11: 8, i12: 7 }],
    downPeriods: [
      { id: 'dp-2026-11-14', start: '2026-11-14', plannedEnd: '2026-11-20', endedOn: '2026-11-17', declaredAt: '2026-11-14T13:00:00.000Z', note: 'Flu, “bad” one' },
      { id: 'dp-2026-11-19', start: '2026-11-19', plannedEnd: '2026-11-23', declaredAt: '2026-11-19T13:00:00.000Z' },
    ],
    timeZoneSettings: [{ id: 'time-zone', zone: 'America/Los_Angeles' }],
  }
}

const stored = (over: Partial<StoredContents> = {}): StoredContents => ({ settings, ...tables(), ...over })
const EXPORTED_AT = '2026-11-21T14:05:00.000Z'
const built = () => buildBackup(stored(), EXPORTED_AT).backup
const fileText = (backup: unknown) => JSON.stringify(backup)
const without = <T extends object>(object: T, key: keyof T) => Object.fromEntries(Object.entries(object).filter(([k]) => k !== key))

describe('the export file', () => {
  it('names the app and version, carries every table in order, and leaves the phone’s own lastExportedAt out', () => {
    const { backup, unreadable } = buildBackup(stored(), EXPORTED_AT)
    expect(unreadable).toEqual([])
    expect(Object.keys(backup)).toEqual(['app', 'schemaVersion', 'exportedAt', 'settings', ...BACKUP_TABLES])
    expect(backup).toMatchObject({ app: 'knee-rebuild', schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: EXPORTED_AT })
    expect(backup.settings).toEqual(without(settings, 'lastExportedAt'))
    for (const name of BACKUP_TABLES) expect(backup[name], name).toHaveLength(tables()[name].length)
  })

  it('lists each table’s rows in key order, as the phone reads them, whatever order they came in', () => {
    const shuffled = stored({ setLogs: [...tables().setLogs].reverse(), locations: [oldHotel, home, hotel], programOverrides: [...tables().programOverrides].reverse() })
    const { backup } = buildBackup(shuffled, EXPORTED_AT)
    expect(backup.setLogs.map((s) => s.id)).toEqual(tables().setLogs.map((s) => s.id))
    expect(backup.locations.map((l) => l.id)).toEqual(['loc-1', 'loc-2', 'planet-fitness'])
    expect(backup.programOverrides.map((o) => o.slotId)).toEqual(['p1a-1', 'p1a-2', 'p1b-1'])
    expect(backupText(backup)).toBe(backupText(built()))
  })

  it('writes each row as the app stores it now: an M3 settings row gets the gym and bag defaults', () => {
    const { activeLocationId: _a, kit: _k, lastExportedAt: _l, ...m3 } = settings
    void [_a, _k, _l]
    const { backup } = buildBackup(stored({ settings: m3 as Settings }), EXPORTED_AT)
    expect(backup.settings).toMatchObject({ activeLocationId: 'planet-fitness', kit: ['ankle-strap', 'mini-band'] })
  })

  it('keeps a row that no longer reads as stored, as it is, and names it, rather than dropping it', () => {
    const bad = { ...tables().runs[0], maxPain: 11 } as BackupTables['runs'][number]
    const { backup, unreadable } = buildBackup(stored({ runs: [bad] }), EXPORTED_AT)
    expect(backup.runs).toEqual([bad])
    expect(unreadable).toEqual([expect.stringMatching(/^The run “run-2026-11-02” \(maxPain: .+\)\.$/)])
  })

  it('refuses, in words, a phone with no settings yet', () => {
    expect(() => buildBackup(stored({ settings: undefined }), EXPORTED_AT)).toThrow('There are no settings on this phone to export yet. Open Today once so the app can seed them.')
  })

  it('is two-space JSON with a final newline, named for the day it is written', () => {
    const text = backupText(built())
    expect(text.startsWith('{\n  "app": "knee-rebuild",\n  "schemaVersion": 12,\n  "exportedAt": "2026-11-21T14:05:00.000Z",\n')).toBe(true)
    expect(text.endsWith('}\n')).toBe(true)
    expect(backupFileName('2026-11-21')).toBe('knee-rebuild-2026-11-21.json')
  })
})

describe('reading a file back', () => {
  it('reads its own export back exactly', () => {
    const backup = built()
    const read = parseBackup(backupText(backup))
    expect(read).toEqual({ ok: true, backup, migratedFrom: null })
    if (read.ok) expect(backupText(read.backup)).toBe(backupText(backup))
  })

  it('refuses what isn’t a backup at all', () => {
    expect(parseBackup('{"app": "knee-rebuild", ')).toEqual({ ok: false, refusal: 'This file isn’t a Knee Rebuild backup: it doesn’t read as JSON. Nothing was imported.' })
    for (const text of ['[]', 'null', '"knee-rebuild"', '{"schemaVersion": 4}']) {
      expect(parseBackup(text), text).toEqual({ ok: false, refusal: 'This file isn’t a Knee Rebuild backup: it doesn’t name the app that wrote it. Nothing was imported.' })
    }
  })

  it('refuses another app’s file in words, without quoting what it calls itself', () => {
    const read = parseBackup(fileText({ ...built(), app: 'strong-app' }))
    expect(read).toEqual({ ok: false, refusal: 'This file is from another app, not Knee Rebuild. Nothing was imported.' })
  })

  it('refuses a newer schema version, saying how to get an app that reads it, in the update prompt’s own words', () => {
    expect(parseBackup(fileText({ ...built(), schemaVersion: 13 }))).toEqual({
      ok: false,
      refusal:
        'This backup is from a newer version of the app (schema version 13; this one reads up to 12). Open the app with a signal and tap Reload now when “A new version is ready” shows, then import it again. Nothing was imported.',
    })
    // The prompt the refusal sends Shawn to is the one the app shows (src/App.tsx): its sentence and its button.
    expect(appSource).toContain('<span>A new version is ready. It will not reload on its own.</span>')
    expect(appSource).toMatch(/>\s*Reload now\s*</)
  })

  it('refuses a missing or nonsense version, and one older than any backup', () => {
    const noVersion = 'This backup has no schema version, so the app can’t tell how to read it. Nothing was imported.'
    expect(parseBackup(fileText(without(built(), 'schemaVersion')))).toEqual({ ok: false, refusal: noVersion })
    for (const v of ['4', 3.5, 0, -1, null]) expect(parseBackup(fileText({ ...built(), schemaVersion: v })), String(v)).toEqual({ ok: false, refusal: noVersion })
    expect(parseBackup(fileText({ ...built(), schemaVersion: 1 }))).toEqual({
      ok: false,
      refusal: 'This backup says schema version 1, and no backup was ever written below version 2, so the app can’t read it. Nothing was imported.',
    })
  })

  it('refuses a part the app doesn’t keep, the phone’s own lastExportedAt and a settings key included', () => {
    expect(parseBackup(fileText({ ...built(), notes: 'hi' }))).toEqual({ ok: false, refusal: 'This backup has a part the app doesn’t keep, “notes”. Nothing was imported.' })
    expect(parseBackup('{"app":"knee-rebuild","schemaVersion":4,"__proto__":{"polluted":true}}')).toMatchObject({ ok: false, refusal: expect.stringContaining('“__proto__”') })
    const lastExport = parseBackup(fileText({ ...built(), settings: { ...built().settings, lastExportedAt: EXPORTED_AT } }))
    expect(lastExport).toMatchObject({ ok: false, refusal: expect.stringMatching(/^This backup’s settings don’t read as the app stores them \(.*lastExportedAt.*\)\. Nothing was imported\.$/) })
    expect(parseBackup(fileText({ ...built(), settings: { ...built().settings, id: 'settings' } }))).toMatchObject({ ok: false })
    expect(({}) as Record<string, unknown>).not.toHaveProperty('polluted')
  })

  it('refuses settings the Settings form would refuse: a start date that isn’t a Monday, a rest timer off its stepper', () => {
    const settingsWith = (over: Partial<Settings>) => parseBackup(fileText({ ...built(), settings: { ...built().settings, ...over } }))
    expect(settingsWith({ startDate: '2026-11-04' })).toEqual({
      ok: false,
      refusal: 'This backup’s settings don’t read as the app stores them (startDate: the start date is a Monday, the day weeks start). Nothing was imported.',
    })
    expect(settingsWith({ restTimerSeconds: 99999 })).toMatchObject({ ok: false, refusal: expect.stringMatching(/^This backup’s settings don’t read as the app stores them \(restTimerSeconds: .+\)\. Nothing was imported\.$/) })
    expect(settingsWith({ restTimerSeconds: 5 })).toMatchObject({ ok: false, refusal: expect.stringContaining('restTimerSeconds') })
    expect(settingsWith({ startDate: '2026-11-09', restTimerSeconds: 600 })).toMatchObject({ ok: true })
    expect(settingsWith({ restTimerSeconds: 15 })).toMatchObject({ ok: true })
  })

  it('refuses a file missing its date, its settings or a table, or with a table that isn’t a list', () => {
    expect(parseBackup(fileText({ ...built(), exportedAt: 'Nov 21' }))).toEqual({ ok: false, refusal: 'This backup doesn’t say when it was exported. Nothing was imported.' })
    expect(parseBackup(fileText(without(built(), 'settings')))).toEqual({ ok: false, refusal: 'This backup has no settings. Nothing was imported.' })
    expect(parseBackup(fileText(without(built(), 'runs')))).toEqual({ ok: false, refusal: 'This backup has no list of runs. Nothing was imported.' })
    expect(parseBackup(fileText({ ...built(), setLogs: {} }))).toEqual({ ok: false, refusal: 'This backup’s sets aren’t a list. Nothing was imported.' })
  })

  it('refuses the whole file for one row the app wouldn’t store, naming its table and row', () => {
    const backup = built()
    const setLogs = backup.setLogs.map((s, i) => (i === 2 ? { ...s, painDuring: 11 } : s))
    const read = parseBackup(fileText({ ...backup, setLogs }))
    expect(read).toMatchObject({ ok: false, refusal: expect.stringMatching(/^This backup’s sets, row 3, doesn’t read as the app stores it \(painDuring: .+\)\. Nothing was imported\.$/) })
    // Strict rows: a key the schema doesn't know, a link that isn't Strava's, an edit with nothing in it.
    expect(parseBackup(fileText({ ...backup, workouts: [{ ...backup.workouts[0], mood: 'good' }] }))).toMatchObject({ ok: false, refusal: expect.stringContaining('This backup’s sessions, row 1') })
    expect(parseBackup(fileText({ ...backup, runs: [{ ...backup.runs[0], stravaUrl: 'javascript:alert(1)' }] }))).toMatchObject({ ok: false, refusal: expect.stringContaining('This backup’s runs, row 1') })
    expect(parseBackup(fileText({ ...backup, programOverrides: [{ slotId: 'p1a-1', editedOn: '2026-11-16' }] }))).toMatchObject({ ok: false, refusal: expect.stringContaining('This backup’s Program edits, row 1') })
  })

  it('refuses two rows on one key, which would otherwise leave one of them silently', () => {
    const backup = built()
    const first = backup.workouts[0]
    expect(parseBackup(fileText({ ...backup, workouts: [first, { ...first, notes: 'again' }] }))).toEqual({
      ok: false,
      refusal: 'This backup lists the session “2026-11-03-p1-a” twice. Nothing was imported.',
    })
    const edit = backup.programOverrides[0]
    expect(parseBackup(fileText({ ...backup, programOverrides: [edit, edit] }))).toMatchObject({ ok: false, refusal: expect.stringContaining('the Program edit “p1a-1” twice') })
    const longId = `${'x'.repeat(60)}\u0007`
    const run = backup.runs[0]
    expect(parseBackup(fileText({ ...backup, runs: [{ ...run, id: longId }, { ...run, id: longId }] }))).toMatchObject({
      ok: false,
      refusal: `This backup lists the run “${'x'.repeat(40)}…” twice. Nothing was imported.`,
    })
  })

  it('quotes nothing from the file whole: a key it doesn’t keep is named cut short, with no control or format characters, however long', () => {
    const backup = built()
    const huge = `\u202E${'x'.repeat(20_000)}`
    const unsafe = /[\p{Cc}\p{Cf}]/u
    const refusals = [
      parseBackup(fileText({ ...backup, runs: [{ ...backup.runs[0], [huge]: 1 }] })),
      parseBackup(fileText({ ...backup, settings: { ...backup.settings, [huge]: 1 } })),
      parseBackup(fileText({ ...backup, settings: { ...backup.settings, redFlag: { ...backup.settings.redFlag, [huge]: 1 } } })),
      parseBackup(fileText({ ...backup, [huge]: 1 })),
      parseBackup(fileText({ ...backup, runs: [{ ...backup.runs[0], id: huge }, { ...backup.runs[0], id: huge }] })),
      parseBackup(fileText({ ...backup, workouts: [{ ...backup.workouts[0], ['\u0007bell\u0000']: 1 }] })),
    ].map((read) => (read.ok ? '' : read.refusal))
    for (const refusal of refusals) {
      expect(refusal.length, refusal.slice(0, 80)).toBeGreaterThan(0)
      expect(refusal.length, refusal.slice(0, 80)).toBeLessThan(200)
      expect(refusal, refusal.slice(0, 80)).not.toMatch(unsafe)
    }
    expect(refusals[0]).toBe(`This backup’s runs, row 1, doesn’t read as the app stores it (a part the app doesn’t keep, “${'x'.repeat(40)}…”). Nothing was imported.`)
    expect(refusals[2]).toBe(`This backup’s settings don’t read as the app stores them (redFlag: a part the app doesn’t keep, “${'x'.repeat(40)}…”). Nothing was imported.`)
    expect(refusals[5]).toBe('This backup’s sessions, row 1, doesn’t read as the app stores it (a part the app doesn’t keep, “ bell ”). Nothing was imported.')
    // Two keys it doesn't keep: the first is named, the rest counted.
    expect(parseBackup(fileText({ ...backup, workouts: [{ ...backup.workouts[0], mood: 1, weather: 2 }] }))).toEqual({
      ok: false,
      refusal: 'This backup’s sessions, row 1, doesn’t read as the app stores it (a part the app doesn’t keep, “mood”, and 1 more). Nothing was imported.',
    })
  })

  it('refuses a file past any size a backup comes near, before reading it', () => {
    expect(sizeProblem(BACKUP_MAX_BYTES)).toBeNull()
    expect(sizeProblem(12.34 * 1024 * 1024)).toBe('This file is 12.3 MB, past the 10 MB no backup of this app comes near, so it isn’t one. Nothing was imported.')
    expect(parseBackup(' '.repeat(BACKUP_MAX_BYTES + 1))).toEqual({ ok: false, refusal: sizeProblem(BACKUP_MAX_BYTES + 1) })
  })
})

describe('older files carried forward', () => {
  // Version 2 as the M3 phone stored it: settings from before gyms, no gyms list, no Program edits.
  const { activeLocationId: _a, kit: _k, lastExportedAt: _l, ...m3Settings } = settings
  void [_a, _k, _l]
  const v2 = () => {
    const t = tables()
    return {
      app: 'knee-rebuild',
      schemaVersion: 2,
      exportedAt: EXPORTED_AT,
      settings: m3Settings,
      workouts: t.workouts.map((w) => without(without(without(w, 'locationId'), 'sessionRpe'), 'durationMinutes')),
      setLogs: t.setLogs.map((s) => without(s, 'rackCapped')),
      morningChecks: t.morningChecks,
      runs: t.runs.map((r) => without(without(without(without(r, 'locationId'), 'rpe'), 'avgHr'), 'maxHr')),
      gateTests: t.gateTests,
      sessionMoves: t.sessionMoves,
    }
  }
  const v3 = () => ({ ...v2(), schemaVersion: 3, settings: without(settings, 'lastExportedAt'), workouts: tables().workouts.map((w) => without(without(w, 'sessionRpe'), 'durationMinutes')), locations: tables().locations })
  // Version 5 as the build before metrics phase 1 wrote it: every list, and runs and sessions without their RPE or minutes.
  const v5 = () => ({ ...v3(), schemaVersion: 5, programOverrides: tables().programOverrides, addedSlots: tables().addedSlots })
  // Version 6 as the build before metrics phase 2 wrote it: sessions with their RPE and minutes, runs with their RPE but no heart rate, and no heart-rate settings list.
  const v6 = () => ({ ...v5(), schemaVersion: 6, workouts: tables().workouts, runs: tables().runs.map((r) => without(without(r, 'avgHr'), 'maxHr')) })
  // Version 7 as the build before metrics phase 3 wrote it: v6 plus the runs' heart rate and the heart-rate settings list, and no VO2 max readings list.
  const v7 = () => ({ ...v6(), schemaVersion: 7, runs: tables().runs, hrSettings: tables().hrSettings })
  // Version 8 as the build before Batch A wrote it: v7 plus the VO2 max readings list, and no questionnaire lists.
  const v8 = () => ({ ...v7(), schemaVersion: 8, vo2Readings: tables().vo2Readings })

  // Version 9 as the build before Batch D wrote it: v8 plus both questionnaire lists, and checks with no tags or late mark.
  const v9 = () => ({ ...v8(), schemaVersion: 9, koosEntries: tables().koosEntries, aclRsiEntries: tables().aclRsiEntries })

  // Version 10 as the build before Batch E wrote it: v9 with Batch D's tagged and late checks, and no down periods list.
  const v10 = () => {
    const [first, second] = tables().morningChecks
    if (!first || !second) throw new Error('fixture has two checks')
    return { ...v9(), schemaVersion: 10, morningChecks: [{ ...first, tags: ['poor-sleep', 'nsaid'] }, { ...second, loggedOn: '2026-11-14' }] }
  }
  // Version 11 as the build before M-U1 wrote it: v10 with Batch E's down periods, and no time zone list.
  const v11 = () => ({ ...v10(), schemaVersion: 11, downPeriods: tables().downPeriods })

  it('has a step for every version from the oldest up to this one', () => {
    for (let v = OLDEST_SCHEMA_VERSION; v < BACKUP_SCHEMA_VERSION; v++) expect(MIGRATIONS[v], `version ${v}`).toBeTypeOf('function')
  })

  it('version 2 gains an empty gyms list, version 3 an empty Program edits list, version 4 an empty added exercises list, version 5 nothing, version 6 an empty heart-rate settings list, version 7 an empty VO2 max readings list, version 8 both empty questionnaire lists in the one step, version 9 nothing', () => {
    expect(MIGRATIONS[2]?.(v2())).toEqual({ ...v2(), schemaVersion: 3, locations: [] })
    expect(MIGRATIONS[3]?.(v3())).toEqual({ ...v3(), schemaVersion: 4, programOverrides: [] })
    expect(MIGRATIONS[4]?.({ ...v3(), schemaVersion: 4, programOverrides: [] })).toEqual({ ...v3(), schemaVersion: 5, programOverrides: [], addedSlots: [] })
    expect(MIGRATIONS[5]?.(v5())).toEqual({ ...v5(), schemaVersion: 6 })
    expect(MIGRATIONS[6]?.(v6())).toEqual({ ...v6(), schemaVersion: 7, hrSettings: [] })
    expect(MIGRATIONS[7]?.(v7())).toEqual({ ...v7(), schemaVersion: 8, vo2Readings: [] })
    // Both lists in the one step, or every file at version 8 or below would be refused for the missing second list.
    expect(MIGRATIONS[8]?.(v8())).toEqual({ ...v8(), schemaVersion: 9, koosEntries: [], aclRsiEntries: [] })
    // Batch D adds only optional fields to a morning check: no tag or late mark is invented.
    expect(MIGRATIONS[9]?.(v9())).toEqual({ ...v9(), schemaVersion: 10 })
    // Batch E: an empty down periods list; no period is invented.
    expect(MIGRATIONS[10]?.(v10())).toEqual({ ...v10(), schemaVersion: 11, downPeriods: [] })
    // M-U1: an empty time zone list; no zone is invented, so an older file means "keep this phone's" (timeZoneOnImport).
    expect(MIGRATIONS[11]?.(v11())).toEqual({ ...v11(), schemaVersion: 12, timeZoneSettings: [] })
  })

  it('reads a version 11 file with no time zone list as one with none', () => {
    const read = parseBackup(fileText(v11()))
    expect(read).toMatchObject({ ok: true, migratedFrom: 11, backup: { timeZoneSettings: [], downPeriods: tables().downPeriods } })
  })

  it('takes a file’s zone this phone doesn’t know: its shape is checked, the zone is asked about at use (PROGRAM-QUESTIONS 204, 206)', () => {
    const read = parseBackup(fileText({ ...built(), timeZoneSettings: [{ id: 'time-zone', zone: 'Mars/Olympus_Mons' }] }))
    expect(read).toMatchObject({ ok: true, backup: { timeZoneSettings: [{ id: 'time-zone', zone: 'Mars/Olympus_Mons' }] } })
    expect(parseBackup(fileText({ ...built(), timeZoneSettings: [{ id: 'time-zone', zone: 'not a zone' }] }))).toMatchObject({
      ok: false,
      refusal: expect.stringContaining('This backup’s time zone settings, row 1'),
    })
  })

  it('a step leaves a list the file already has for the schema to judge', () => {
    expect(MIGRATIONS[2]?.({ ...v2(), locations: [home] })).toMatchObject({ locations: [home] })
    expect(parseBackup(fileText({ ...v2(), locations: [{ ...home, name: '' }] }))).toMatchObject({ ok: false, refusal: expect.stringContaining('This backup’s gyms, row 1') })
  })

  it('reads a version 2 file as this version’s, with the M4b defaults, and says what it came from', () => {
    const read = parseBackup(fileText(v2()))
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.migratedFrom).toBe(2)
    expect(read.backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION)
    expect(read.backup.settings).toEqual({ ...m3Settings, activeLocationId: 'planet-fitness', kit: ['ankle-strap', 'mini-band'] })
    expect(read.backup.locations).toEqual([])
    expect(read.backup.programOverrides).toEqual([])
    expect(read.backup.addedSlots).toEqual([])
    expect(read.backup.setLogs).toEqual(v2().setLogs)
  })

  it('reads a version 3 file with its gyms and no edits', () => {
    const read = parseBackup(fileText(v3()))
    expect(read).toMatchObject({ ok: true, migratedFrom: 3, backup: { locations: tables().locations, programOverrides: [], addedSlots: [] } })
  })

  it('reads a version 5 file with runs keeping their effort words, and invents no RPE or minutes', () => {
    const read = parseBackup(fileText(v5()))
    expect(read).toMatchObject({ ok: true, migratedFrom: 5 })
    if (!read.ok) return
    expect(read.backup.runs.map((r) => [r.effort, r.rpe])).toEqual([
      ['easy', undefined],
      ['moderate', undefined],
    ])
    expect(read.backup.workouts.map((w) => [w.sessionRpe, w.durationMinutes])).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ])
  })

  it('reads a version 6 file with an empty heart-rate settings list, and invents no heart rate on its runs', () => {
    const read = parseBackup(fileText(v6()))
    expect(read).toMatchObject({ ok: true, migratedFrom: 6 })
    if (!read.ok) return
    expect(read.backup.hrSettings).toEqual([])
    expect(read.backup.runs.map((r) => [r.avgHr, r.maxHr])).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ])
    expect(read.backup.runs.map((r) => r.rpe)).toEqual([3, undefined])
  })

  it('reads a version 7 file with an empty VO2 max readings list, and invents no reading', () => {
    const read = parseBackup(fileText(v7()))
    expect(read).toMatchObject({ ok: true, migratedFrom: 7 })
    if (!read.ok) return
    expect(read.backup.vo2Readings).toEqual([])
    expect(read.backup.hrSettings).toEqual(tables().hrSettings)
    expect(read.backup.runs.map((r) => [r.avgHr, r.maxHr])).toEqual([
      [150, 171],
      [undefined, undefined],
    ])
  })

  it('reads a version 8 file with empty questionnaire lists, and invents no entry', () => {
    const read = parseBackup(fileText(v8()))
    expect(read).toMatchObject({ ok: true, migratedFrom: 8 })
    if (!read.ok) return
    expect(read.backup.koosEntries).toEqual([])
    expect(read.backup.aclRsiEntries).toEqual([])
    expect(read.backup.vo2Readings).toEqual(tables().vo2Readings)
  })

  it('reads a version 9 file and invents no tags and no late mark', () => {
    const read = parseBackup(fileText(v9()))
    expect(read).toMatchObject({ ok: true, migratedFrom: 9 })
    if (!read.ok) return
    expect(read.backup.morningChecks).toEqual(tables().morningChecks)
    for (const check of read.backup.morningChecks) {
      expect('tags' in check).toBe(false)
      expect('loggedOn' in check).toBe(false)
    }
  })

  it('carries a check’s tags and late mark through, and refuses a bad one in words', () => {
    const backup = built()
    const [first, second] = backup.morningChecks
    if (!first || !second) throw new Error('fixture has two checks')
    const tagged = { ...first, tags: ['poor-sleep', 'nsaid'] }
    const late = { ...second, loggedOn: '2026-11-14' }
    const read = parseBackup(fileText({ ...backup, morningChecks: [tagged, late] }))
    expect(read).toMatchObject({ ok: true, backup: { morningChecks: [tagged, late] } })
    const refusal = (row: unknown) => {
      const r = parseBackup(fileText({ ...backup, morningChecks: [row] }))
      return r.ok ? '' : r.refusal
    }
    expect(refusal({ ...first, tags: ['hangover'] })).toMatch(/^This backup’s morning checks, row 1, doesn’t read as the app stores it \(tags.*\)\. Nothing was imported\.$/)
    expect(refusal({ ...first, tags: ['brace', 'brace'] })).toBe('This backup’s morning checks, row 1, doesn’t read as the app stores it (tags: each tag once). Nothing was imported.')
    expect(refusal({ ...first, loggedOn: first.date })).toBe('This backup’s morning checks, row 1, doesn’t read as the app stores it (loggedOn: a check logged late is logged after the morning it describes). Nothing was imported.')
  })

  it('reads a version 10 file with its tags and late marks, and invents no down period', () => {
    const read = parseBackup(fileText(v10()))
    expect(read).toMatchObject({ ok: true, migratedFrom: 10 })
    if (!read.ok) return
    expect(read.backup.downPeriods).toEqual([])
    expect(read.backup.morningChecks).toEqual(v10().morningChecks)
  })

  it('carries the down periods through, and refuses a bad one in words', () => {
    const backup = built()
    expect(parseBackup(fileText(backup))).toMatchObject({ ok: true, backup: { downPeriods: tables().downPeriods } })
    const refusal = (row: unknown) => {
      const r = parseBackup(fileText({ ...backup, downPeriods: [row] }))
      return r.ok ? '' : r.refusal
    }
    const [period] = tables().downPeriods
    if (!period) throw new Error('fixture has a period')
    expect(refusal({ ...period, plannedEnd: '2026-11-30' })).toBe('This backup’s down periods, row 1, doesn’t read as the app stores it (plannedEnd: a down period runs 3 to 14 days from its start). Nothing was imported.')
    expect(refusal({ ...period, endedOn: '2026-11-20' })).toBe('This backup’s down periods, row 1, doesn’t read as the app stores it (endedOn: a down period ends early on a day from its start to the day before its planned end). Nothing was imported.')
    expect(parseBackup(fileText({ ...backup, downPeriods: [period, period] }))).toEqual({ ok: false, refusal: 'This backup lists the down period “dp-2026-11-14” twice. Nothing was imported.' })
  })

  it('a version with no step can’t be carried', () => {
    expect(() => migrateForward({ schemaVersion: 1 })).toThrow('no step carries a version 1 backup forward')
    expect(migrateForward({ schemaVersion: 12, a: 1 })).toEqual({ schemaVersion: 12, a: 1 })
  })
})

describe('what a file holds', () => {
  it('counts each table, the archived gyms, and the days logged', () => {
    expect(summarize(tables())).toEqual({
      counts: { workouts: 2, setLogs: 5, morningChecks: 2, runs: 2, gateTests: 2, sessionMoves: 1, locations: 3, programOverrides: 3, addedSlots: 2, hrSettings: 1, vo2Readings: 2, koosEntries: 2, aclRsiEntries: 1, downPeriods: 2, timeZoneSettings: 1 },
      archivedGyms: 1,
      first: '2026-11-02',
      last: '2026-11-14',
    })
  })

  it('has no days with nothing logged', () => {
    expect(loggedRange({ workouts: [], runs: [], morningChecks: [], gateTests: [] })).toEqual({ first: null, last: null })
  })

  it('names what an import would erase: rows on the phone the file doesn’t have, by key', () => {
    const file = tables()
    const phone = tables()
    phone.workouts.push({ ...phone.workouts[0]!, id: '2026-11-12-p1-b', date: '2026-11-12', templateId: 'p1-b' })
    phone.setLogs.push({ ...phone.setLogs[0]!, id: 'a' }, { ...phone.setLogs[0]!, id: 'b' })
    phone.programOverrides.push({ slotId: 'p1c-1', cues: ['New'], editedOn: '2026-11-21' })
    // A pre-phase-2 file has no heart-rate row, so an import from one erases the phone's: named as "1 heart rate setting" (the row holds both numbers; accepted wording, PROGRAM-QUESTIONS 150).
    file.hrSettings = []
    // A pre-phase-3 file carries no readings, so an import from one erases the phone's, named through TABLE_WORDS ("2 VO2 max readings").
    file.vo2Readings = []
    // A pre-Batch-A file carries no questionnaire entries, so an import from one erases the phone's ("2 KOOS entries", "1 ACL-RSI entry").
    file.koosEntries = []
    file.aclRsiEntries = []
    // A pre-Batch-E file carries no down periods ("2 down periods"); a standing one stays on import all the same (downPeriodsOnImport).
    file.downPeriods = []
    // A row on the same key that changed is replaced, not lost.
    phone.runs[0] = { ...phone.runs[0]!, notes: 'edited' }
    expect(lostOnImport(phone, file)).toEqual([
      { table: 'workouts', count: 1 },
      { table: 'setLogs', count: 2 },
      { table: 'programOverrides', count: 1 },
      { table: 'hrSettings', count: 1 },
      { table: 'vo2Readings', count: 2 },
      { table: 'koosEntries', count: 2 },
      { table: 'aclRsiEntries', count: 1 },
      { table: 'downPeriods', count: 2 },
    ])
    expect(lostOnImport(file, phone)).toEqual([])
  })
})

describe('down periods through an import (Batch E, PROGRAM-QUESTIONS 189)', () => {
  const AT = '2026-11-01T13:00:00.000Z'
  const p = (start: string, plannedEnd: string, endedOn?: string): DownPeriod => ({ id: `dp-${start}`, start, plannedEnd, declaredAt: AT, ...(endedOn ? { endedOn } : {}) })
  const TODAY = '2026-11-17'

  it('with nothing standing on the phone, the file’s list comes in whole, and the phone’s past periods go', () => {
    const file = [p('2026-11-02', '2026-11-05'), p('2026-11-20', '2026-11-25')]
    expect(downPeriodsOnImport([], file, TODAY)).toEqual(file)
    expect(downPeriodsOnImport([p('2026-11-08', '2026-11-12')], file, TODAY)).toEqual(file)
  })

  it('never lifts a pause the phone has on: an older file without it leaves it standing', () => {
    const on = p('2026-11-14', '2026-11-20')
    expect(downPeriodsOnImport([on], [], TODAY)).toEqual([on])
    // Ended today still pauses today; dated ahead still stands.
    const endedToday = p('2026-11-14', '2026-11-20', TODAY)
    expect(downPeriodsOnImport([endedToday], [], TODAY)).toEqual([endedToday])
    const ahead = p('2026-11-23', '2026-11-26')
    expect(downPeriodsOnImport([ahead], [], TODAY)).toEqual([ahead])
  })

  it('a file period overlapping the phone’s standing one is left out; the rest come in, in key order', () => {
    const on = p('2026-11-14', '2026-11-20')
    const past = p('2026-11-02', '2026-11-05')
    const overlapping = p('2026-11-18', '2026-11-22')
    const later = p('2026-11-21', '2026-11-25')
    expect(downPeriodsOnImport([on], [later, overlapping, past], TODAY)).toEqual([past, on, later])
    // The same period in both: the phone's row (it may have been ended or extended since).
    expect(downPeriodsOnImport([on], [{ ...on, plannedEnd: '2026-11-16' }], TODAY)).toEqual([on])
  })
})

describe('the red flag through an import (PROGRAM-QUESTIONS 128)', () => {
  const off = { active: false, items: [] }
  const cleared = { active: false, items: [], clearedOn: '2026-11-20', clearNote: 'PT checked it Nov 19: no block' }
  const locking = { active: true, since: '2026-11-05', items: ['locking'] }

  it('never lifts a red flag the phone has on: an older file’s clear state leaves it on, as it was', () => {
    expect(redFlagOnImport(locking, off)).toEqual(locking)
    expect(redFlagOnImport(locking, cleared)).toEqual(locking)
  })

  it('with both on, the flags join, each once, the phone’s first, from the earlier day', () => {
    expect(redFlagOnImport(locking, { active: true, since: '2026-11-03', items: ['giving-way', 'locking'] })).toEqual({ active: true, since: '2026-11-03', items: ['locking', 'giving-way'] })
    expect(redFlagOnImport({ active: true, items: ['locking'] }, { active: true, since: '2026-11-07', items: ['numbness'] })).toEqual({ active: true, since: '2026-11-07', items: ['locking', 'numbness'] })
  })

  it('with the phone’s flag off, or no settings on the phone, the file’s state comes in whole, its last clear and note included', () => {
    expect(redFlagOnImport(cleared, locking)).toEqual(locking)
    expect(redFlagOnImport(off, cleared)).toEqual(cleared)
    expect(redFlagOnImport(undefined, locking)).toEqual(locking)
  })

  const fileSettings = without(settings, 'lastExportedAt') as Omit<Settings, 'lastExportedAt'>

  it('the confirm is told which flag the import keeps on, and nothing when the file has it on too', () => {
    expect(settingsOnImport({ ...settings, redFlag: locking }, fileSettings)).toEqual({ keptRedFlag: locking, changes: [] })
    expect(settingsOnImport({ ...settings, redFlag: locking }, { ...fileSettings, redFlag: locking })).toEqual({ keptRedFlag: null, changes: [] })
    expect(settingsOnImport({ ...settings, redFlag: { ...locking, items: ['locking', 'numbness'] } }, { ...fileSettings, redFlag: locking }).keptRedFlag).toEqual({ ...locking, items: ['locking', 'numbness'] })
    expect(settingsOnImport(settings, fileSettings)).toEqual({ keptRedFlag: null, changes: [] })
  })

  it('names each setting the file changes: the injured side, the start date, the phase and the week it was entered', () => {
    const file = { ...fileSettings, injuredSide: 'left' as const, startDate: '2026-11-09', currentPhase: 1, phaseEnteredWeek: 1, painPerSet: false }
    expect(settingsOnImport(settings, file).changes).toEqual([
      { field: 'injuredSide', phone: 'right', file: 'left' },
      { field: 'startDate', phone: '2026-11-02', file: '2026-11-09' },
      { field: 'currentPhase', phone: 2, file: 1 },
      { field: 'phaseEnteredWeek', phone: 4, file: 1 },
    ])
    expect(settingsOnImport(undefined, file)).toEqual({ keptRedFlag: null, changes: [] })
  })
})

const NY = 'America/New_York'

describe('the export reminder', () => {
  it('reads the export’s day in America/New_York, Shawn’s zone', () => {
    // 10:30 pm on Monday Nov 9 in New York is already Nov 10 in UTC.
    expect(exportDay('2026-11-10T03:30:00.000Z', NY)).toBe('2026-11-09')
    expect(exportDay('2026-11-10T05:00:00.000Z', NY)).toBe('2026-11-10')
    expect(exportDay('2026-11-09T22:30:00-05:00', NY)).toBe('2026-11-09')
  })

  it('reads it in the user’s zone (M-U1): the same instant is another day in London or Tokyo', () => {
    expect(exportDay('2026-11-10T03:00:00Z', NY)).toBe('2026-11-09')
    expect(exportDay('2026-11-10T03:00:00Z', 'Europe/London')).toBe('2026-11-10')
    expect(exportDay('2026-11-10T03:00:00Z', 'Asia/Tokyo')).toBe('2026-11-10')
    expect(daysSinceExport('2026-11-10T03:00:00Z', '2026-11-18', NY)).toBe(9)
    expect(daysSinceExport('2026-11-10T03:00:00Z', '2026-11-18', 'Asia/Tokyo')).toBe(8)
    expect(exportNudge('2026-11-10T03:00:00Z', '2026-11-17', null, NY)).toEqual({ kind: 'since-export', days: 8 })
    expect(exportNudge('2026-11-10T03:00:00Z', '2026-11-17', null, 'Asia/Tokyo')).toBeNull()
  })

  it('counts whole days since the last export, 0 the same day, null when never', () => {
    expect(daysSinceExport(undefined, '2026-11-20', NY)).toBeNull()
    expect(daysSinceExport('2026-11-10T03:30:00.000Z', '2026-11-09', NY)).toBe(0)
    expect(daysSinceExport('2026-11-10T03:30:00.000Z', '2026-11-18', NY)).toBe(9)
    // An export stamped after today (a phone clock set ahead, then back) reads as today's.
    expect(daysSinceExport('2026-11-25T12:00:00.000Z', '2026-11-20', NY)).toBe(0)
  })

  it('says so once the last export is more than 7 days old', () => {
    const at = '2026-11-10T15:00:00.000Z'
    expect(exportNudge(at, '2026-11-17', '2026-11-02', NY)).toBeNull()
    expect(exportNudge(at, '2026-11-18', '2026-11-02', NY)).toEqual({ kind: 'since-export', days: 8 })
    expect(exportNudge(at, '2026-11-19', null, NY)).toEqual({ kind: 'since-export', days: 9 })
  })

  it('an import records the file’s stamp, or the import’s own moment when the file says it was written later (a clock set ahead, or a hand edit)', () => {
    const now = '2026-12-20T15:00:00.000Z'
    expect(importStamp('2026-11-21T14:05:00.000Z', now)).toBe('2026-11-21T14:05:00.000Z')
    expect(importStamp('2099-01-01T00:00:00Z', now)).toBe(now)
    expect(importStamp('2026-12-20T15:00:00.001Z', now)).toBe(now)
    expect(importStamp('2026-12-20T09:59:00-05:00', now)).toBe('2026-12-20T09:59:00-05:00')
    // So a file stamped decades ahead can't keep the reminder quiet: it shows once the import is a week old.
    expect(exportNudge(importStamp('2099-01-01T00:00:00Z', now), '2026-12-28', '2026-11-02', NY)).toEqual({ kind: 'since-export', days: 8 })
  })

  it('an old stamp counts its days right, whatever its year', () => {
    expect(daysSinceExport('0001-01-01T12:00:00Z', '2026-11-02', NY)).toBe(739_921)
  })

  it('never exported: counts from the first thing logged, and says nothing with nothing logged', () => {
    expect(exportNudge(undefined, '2026-11-20', null, NY)).toBeNull()
    expect(exportNudge(undefined, '2026-11-09', '2026-11-02', NY)).toBeNull()
    expect(exportNudge(undefined, '2026-11-10', '2026-11-02', NY)).toEqual({ kind: 'never-exported', days: 8 })
  })
})

describe('the file type', () => {
  it('a built file satisfies the Backup type and backupFrom reads the object form too', () => {
    const backup: Backup = built()
    expect(backupFrom(JSON.parse(backupText(backup)))).toEqual({ ok: true, backup, migratedFrom: null })
  })
})

describe('the time zone through an import (M-U1, PROGRAM-QUESTIONS 206)', () => {
  const row = (zone: string): TimeZoneSetting => ({ id: 'time-zone', zone })
  const LA = row('America/Los_Angeles')
  const NYROW = row('America/New_York')

  it('a file’s row wins', () => {
    expect(timeZoneOnImport([LA], [NYROW])).toEqual([NYROW])
    expect(timeZoneOnImport([], [LA])).toEqual([LA])
  })
  it('a file with no row (an older version) keeps the phone’s', () => {
    expect(timeZoneOnImport([LA], [])).toEqual([LA])
    expect(timeZoneOnImport([], [])).toEqual([])
  })
  it('a file’s zone this phone doesn’t know keeps the phone’s', () => {
    expect(timeZoneOnImport([LA], [row('Mars/Olympus_Mons')])).toEqual([LA])
    expect(timeZoneOnImport([], [row('Mars/Olympus_Mons')])).toEqual([])
  })

  it('says what changes, in zones: the phone’s as it counts now, then the file’s as it will count', () => {
    expect(timeZoneImportChange([LA], [NYROW])).toEqual({ kind: 'change', phone: 'America/Los_Angeles', file: 'America/New_York' })
    expect(timeZoneImportChange([], [LA])).toEqual({ kind: 'change', phone: 'America/New_York', file: 'America/Los_Angeles' })
    expect(timeZoneImportChange([LA], [LA])).toEqual({ kind: 'same', zone: 'America/Los_Angeles' })
    // Two spellings of one zone are no change.
    expect(timeZoneImportChange([row('america/los_angeles')], [LA])).toEqual({ kind: 'same', zone: 'America/Los_Angeles' })
    expect(timeZoneImportChange([LA], [])).toEqual({ kind: 'no-zone-in-file', zone: 'America/Los_Angeles' })
    expect(timeZoneImportChange([], [])).toEqual({ kind: 'no-zone-in-file', zone: 'America/New_York' })
    expect(timeZoneImportChange([LA], [row('Mars/Olympus_Mons')])).toEqual({ kind: 'unknown-in-file', zone: 'America/Los_Angeles', file: 'Mars/Olympus_Mons' })
    // A phone row this phone can't read counts in New York, as it does on screen.
    expect(timeZoneImportChange([row('Mars/Olympus_Mons')], [LA])).toEqual({ kind: 'change', phone: 'America/New_York', file: 'America/Los_Angeles' })
  })
  it('the zone is never among what an import erases: a file with no row keeps it', () => {
    const phone = { ...tables(), timeZoneSettings: [LA] }
    const file = { ...tables(), timeZoneSettings: [] }
    expect(lostOnImport(phone, { ...file, timeZoneSettings: timeZoneOnImport(phone.timeZoneSettings, file.timeZoneSettings) })).toEqual([])
  })
})

describe('what was logged after the last export', () => {
  const EXPORTED = '2026-11-20T12:00:00.000Z'
  it('never exported: all of it', () => {
    expect(loggedAfterExport(undefined, [])).toBe(true)
  })
  it('a stamp after the export', () => {
    expect(loggedAfterExport(EXPORTED, ['2026-11-20T12:00:01.000Z'])).toBe(true)
    expect(loggedAfterExport(EXPORTED, [undefined, '2026-11-21T01:00:00.000Z'])).toBe(true)
  })
  it('a stamp before or at the export, or none', () => {
    expect(loggedAfterExport(EXPORTED, ['2026-11-20T11:59:59.000Z'])).toBe(false)
    expect(loggedAfterExport(EXPORTED, [EXPORTED])).toBe(false)
    expect(loggedAfterExport(EXPORTED, [undefined, undefined])).toBe(false)
  })
  it('compares instants, not text', () => {
    expect(loggedAfterExport(EXPORTED, ['2026-11-20T07:30:00-05:00'])).toBe(true)
  })
})

describe('whether the last export covers the log', () => {
  const NY = 'America/New_York'
  const empty = { workouts: [], runs: [], morningChecks: [], gateTests: [], setLogs: [], vo2Readings: [], koosEntries: [], aclRsiEntries: [] }
  const oneRun = { ...empty, runs: [{ ...tables().runs[0]!, date: '2026-11-10' }] }

  it('nothing logged', () => {
    expect(exportCover(empty, undefined, NY)).toBe('nothing-logged')
    expect(exportCover(empty, '2026-11-09T15:00:00.000Z', NY)).toBe('nothing-logged')
  })
  it('never exported', () => {
    expect(exportCover(oneRun, undefined, NY)).toBe('never-exported')
  })
  it('compares the newest day with the export’s day, in the user’s zone', () => {
    expect(exportCover(oneRun, '2026-11-09T15:00:00.000Z', NY)).toBe('behind')
    expect(exportCover(oneRun, '2026-11-10T23:00:00.000Z', NY)).toBe('covered')
    expect(exportCover(oneRun, '2026-11-10T03:00:00.000Z', NY)).toBe('behind')
  })
  it('a set logged after the export, the same day', () => {
    const phone = {
      ...empty,
      workouts: [{ ...tables().workouts[1]!, date: '2026-11-10' }],
      setLogs: [{ ...tables().setLogs[0]!, loggedAt: '2026-11-10T20:00:00.000Z' }],
    }
    expect(exportCover(phone, '2026-11-10T18:00:00.000Z', NY)).toBe('behind')
  })
  it('a questionnaire entry dated after the export', () => {
    const phone = { ...empty, koosEntries: [{ ...tables().koosEntries[0]!, date: '2026-11-12' }] }
    expect(exportCover(phone, '2026-11-10T23:00:00.000Z', NY)).toBe('behind')
  })
})

describe('the newest day an import would lose', () => {
  const extraWorkout = () => ({ ...tables().workouts[0]!, id: '2026-11-12-p1-a', date: '2026-11-12' })
  const extraRun = () => ({ ...tables().runs[0]!, id: 'run-extra', date: '2026-11-18' })

  it('is null when the file has everything', () => {
    expect(lastLostOnImport(tables(), tables())).toBeNull()
  })
  it('is the latest date among the rows the file lacks', () => {
    const t = tables()
    expect(lastLostOnImport({ ...t, workouts: [...t.workouts, extraWorkout()], runs: [...t.runs, extraRun()] }, tables())).toBe('2026-11-18')
  })
  it('a lost set has no date of its own', () => {
    const t = tables()
    expect(lastLostOnImport({ ...t, setLogs: [...t.setLogs, { ...t.setLogs[0]!, id: 'extra-set' }] }, tables())).toBeNull()
  })
  it('a row replaced on the same id is not lost', () => {
    const t = tables()
    expect(lastLostOnImport({ ...t, runs: t.runs.map((r) => ({ ...r, notes: 'changed' })) }, tables())).toBeNull()
  })
  it('a newer file loses nothing', () => {
    const t = tables()
    expect(lastLostOnImport(tables(), { ...t, runs: [...t.runs, extraRun()] })).toBeNull()
  })
})
