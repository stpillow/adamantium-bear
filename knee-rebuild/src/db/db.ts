import Dexie, { type EntityTable, type Table } from 'dexie'
import type { AclRsiEntry, AddedSlot, DownPeriod, GateTest, HrSettings, IsoDateTime, KoosEntry, Location, MorningCheck, PhaseUndo, ProgramOverride, Run, SessionMove, SetLog, Settings, TimeZoneSetting, Vo2Reading, Workout } from '../schema/index.ts'

/**
 * The settings row, keyed so there is exactly one. It never holds `lastExportedAt`: the build
 * before M6 parses this row strictly on every settings read, so a key it doesn't know would leave
 * it unable to open the app after a rollback (PROGRAM-QUESTIONS 132). An earlier M6 build did
 * write the key here; `getSettings` still reads it, and the next write takes it out.
 */
export type SettingsRow = Omit<Settings, 'lastExportedAt'> & { id: 'settings' }

/** When this phone last wrote a backup file (`Settings.lastExportedAt`, M6), in a row of its own in the settings table, which no older build reads. */
export interface ExportStampRow {
  id: 'last-export'
  at: IsoDateTime
}

/** What the last phase advance changed, in a row of its own like the export stamp, so it can be undone. */
export type PhaseUndoRow = PhaseUndo & { id: 'phase-undo' }

/**
 * The app's one IndexedDB database. Schema versions are declared here and only here.
 * Version 1 (M0) was empty; version 2 (M3) adds the log tables; version 3 (M4b) adds the gyms,
 * with no upgrade callback, so no version 2 row is rewritten (the home gym is written at launch by
 * `ensureLocations`); version 4 (M6) adds the Program screen's edits, one row per edited slot, keyed
 * by its id, again with no upgrade callback, so no version 3 row is rewritten; version 5 adds the exercises
 * Shawn adds to a session, one row each, again with no upgrade callback; version 6 (metrics phase 1)
 * adds nothing to the store: runs may carry an RPE and workouts a session RPE and minutes, all
 * optional and unindexed, and the bump keeps the backup's schema version in step with this one
 * (src/db/backup.test.ts); version 7 (metrics phase 2) adds the one-row hrSettings table for
 * Shawn's max and resting heart rate, again with no upgrade callback — the numbers live outside
 * the settings row so older builds still read that row untouched (PROGRAM-QUESTIONS 132, 150) —
 * and runs may carry an average and max heart rate, optional and unindexed; version 8 (metrics
 * phase 3) adds the one-reading-per-day vo2Readings table, keyed by date, so typing again the
 * same day replaces, again with no upgrade callback: no reading is ever invented; version 9
 * (Batch A) adds the one-entry-per-day koosEntries and aclRsiEntries questionnaire tables, both
 * keyed by date on the vo2Readings pattern, again with no upgrade callback: no questionnaire
 * entry is ever invented (PROGRAM-QUESTIONS 159); version 10 (Batch D) adds nothing to the store:
 * a morning check may carry the fixed tags and, for a past morning, the day it was saved, both
 * optional and unindexed, and the bump keeps the backup's schema version in step (PROGRAM-QUESTIONS
 * 179); version 11 (Batch E) adds the downPeriods table, one row per declared down period keyed
 * by its id, with no upgrade callback: no period is ever invented, and progression pauses only on
 * the days a stored row covers (PROGRAM-QUESTIONS 189); version 12 (M-U1) adds the one-row
 * timeZoneSettings table, the zone dates are counted in, again with no upgrade callback: no row
 * means America/New_York, so a phone set up before M-U1 counts exactly the dates it did, and the
 * zone stays off the settings row, which older builds parse strictly (PROGRAM-QUESTIONS 132, 203).
 * Never edit a shipped version; add the next one, and keep every change additive.
 */
export class KneeRebuildDb extends Dexie {
  /** The settings row, once this phone has exported the export stamp's row, and after a phase advance the row that can undo it. */
  settings!: Table<SettingsRow | ExportStampRow | PhaseUndoRow, SettingsRow['id'] | ExportStampRow['id'] | PhaseUndoRow['id']>
  workouts!: EntityTable<Workout, 'id'>
  setLogs!: EntityTable<SetLog, 'id'>
  morningChecks!: EntityTable<MorningCheck, 'id'>
  runs!: EntityTable<Run, 'id'>
  gateTests!: EntityTable<GateTest, 'id'>
  sessionMoves!: EntityTable<SessionMove, 'id'>
  locations!: EntityTable<Location, 'id'>
  programOverrides!: EntityTable<ProgramOverride, 'slotId'>
  addedSlots!: EntityTable<AddedSlot, 'id'>
  /** The one heart-rate settings row (metrics phase 2): outside the settings table's strict row, so a rollback still opens (PROGRAM-QUESTIONS 150). */
  hrSettings!: EntityTable<HrSettings, 'id'>
  /** VO2 max readings typed from the watch (metrics phase 3), one per day keyed by date, so a same-day save replaces (PROGRAM-QUESTIONS 153). */
  vo2Readings!: EntityTable<Vo2Reading, 'date'>
  /** KOOS questionnaire entries (Batch A), one per day keyed by date, so a same-day save replaces (PROGRAM-QUESTIONS 158, 159). */
  koosEntries!: EntityTable<KoosEntry, 'date'>
  /** ACL-RSI questionnaire entries (Batch A), one per day keyed by date; the gates rule reads the latest (PROGRAM-QUESTIONS 156, 159). */
  aclRsiEntries!: EntityTable<AclRsiEntry, 'date'>
  /** Declared down periods (Batch E), one row each keyed by id (`dp-<start>`); progression pauses on the days they cover (PROGRAM-QUESTIONS 181, 189). */
  downPeriods!: EntityTable<DownPeriod, 'id'>
  /** The one time zone row (M-U1): outside the settings table's strict row, so a rollback still opens; no row is New York (PROGRAM-QUESTIONS 203). */
  timeZoneSettings!: EntityTable<TimeZoneSetting, 'id'>

  constructor() {
    super('knee-rebuild')
    this.version(1).stores({})
    this.version(2).stores({
      settings: 'id',
      workouts: 'id, date, status, templateId',
      setLogs: 'id, workoutId, exerciseId, [workoutId+slotId]',
      morningChecks: 'id, date',
      runs: 'id, date',
      gateTests: 'id, date, [gate+item]',
      sessionMoves: 'id, week',
    })
    this.version(3).stores({ locations: 'id' })
    this.version(4).stores({ programOverrides: 'slotId' })
    this.version(5).stores({ addedSlots: 'id, templateId' })
    this.version(6).stores({})
    this.version(7).stores({ hrSettings: 'id' })
    this.version(8).stores({ vo2Readings: 'date' })
    this.version(9).stores({ koosEntries: 'date', aclRsiEntries: 'date' })
    this.version(10).stores({})
    this.version(11).stores({ downPeriods: 'id, start' })
    this.version(12).stores({ timeZoneSettings: 'id' })
  }
}

export const db = new KneeRebuildDb()
