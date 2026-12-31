import { loggedAfterExport } from '../../rules/backup.ts'
import type { IsoDate, IsoDateTime, SetLog } from '../../schema/index.ts'
import { lastExportWords } from '../Settings.helpers.ts'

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
