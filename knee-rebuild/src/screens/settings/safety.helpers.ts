import { loggedAfterExport } from '../../rules/backup.ts'
import type { EngineMode } from '../../rules/engineMode.ts'
import type { IsoDate, IsoDateTime, SetLog, Side } from '../../schema/index.ts'
import { lastExportWords, sideWords } from '../Settings.helpers.ts'

/*
 * The words for Settings' confirms (the injured side, the start date, reset, import) and for the
 * Summary's backup line: what the phone is about to change or could lose, said before it does.
 * Pure: no React, no Dexie, no clock. Nothing here decides anything about the knee.
 */

/**
 * After Finish or End: that the session is only on this phone, and how old the last export is. Null
 * with no sets logged, or once an export is newer than everything in the session.
 */
export function sessionBackupLine(input: {
  lastExportedAt: IsoDateTime | undefined
  sets: readonly Pick<SetLog, 'loggedAt'>[]
  finishedAt: IsoDateTime | undefined
  today: IsoDate
  timeZone: string
}): string | null {
  const { lastExportedAt, sets, finishedAt, today, timeZone } = input
  if (sets.length === 0) return null
  if (!loggedAfterExport(lastExportedAt, [...sets.map((s) => s.loggedAt), finishedAt])) return null
  return `This session is only on this phone. ${lastExportWords(lastExportedAt, today, timeZone)}`
}

/** Whether a change of the injured side asks first: once any set or gate test is logged, and while the log is still loading. */
export function sideChangeAsks(history: { setLogs: readonly unknown[]; gateTests: readonly unknown[] } | undefined): boolean {
  return history === undefined || history.setLogs.length > 0 || history.gateTests.length > 0
}

/** The inline confirm for the other knee: what changes from then on, what stays as logged, and the two answers. */
export function sideChangeWords(mode: EngineMode, from: Side, to: Side, gateTests: boolean): { lines: string[]; yes: string; keep: string } {
  const knee = (side: Side) => `the ${sideWords(side).toLowerCase()}`
  const budget = mode === 'tester' ? '' : ` and its reps set the ${from} leg’s budget`
  const lines = [
    `This would change the injured knee from ${knee(from)} to ${knee(to)}.`,
    `From then on the ${to} leg logs first${budget}. Symmetry worked out from logged sets turns the other way round, past sessions included.`,
    'No logged set changes: each keeps the leg it was logged on.',
  ]
  // Gate tests are stored as injured and other, not left and right, so they don't turn with the setting.
  if (gateTests && mode !== 'tester') lines.push('Saved gate tests keep their numbers as entered for the injured and the other leg, so they won’t match the new side.')
  return { lines, yes: `Yes, ${knee(to)} is injured`, keep: `Keep ${knee(from)}` }
}
