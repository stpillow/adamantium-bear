import { TABLE_WORDS, loggedAfterExport, type BackupSummary, type BackupTable, type ExportCover } from '../../rules/backup.ts'
import { daysBetween } from '../../rules/calendar.ts'
import type { EngineMode } from '../../rules/engineMode.ts'
import type { StartDateEffect } from '../../rules/moves.ts'
import type { IsoDate, IsoDateTime, SetLog, Side } from '../../schema/index.ts'
import { dateWords, lastExportWords, lostWords, sideWords } from '../Settings.helpers.ts'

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

/** "Monday Nov 9", with the year when it isn't today's. */
function dayWords(date: IsoDate, today: IsoDate): string {
  const year = date.slice(0, 4)
  return year === today.slice(0, 4) ? dateWords(date) : `${dateWords(date)}, ${year}`
}

/** What a picked start date would change, a line each, shown above Save. */
export function startDatePreviewLines(effect: StartDateEffect, today: IsoDate, to: IsoDate): string[] {
  const { weekNow, weekThen, deloadNow, deloadThen, movesDropped, phaseWeekLost, stopsToday } = effect
  const start = dayWords(to, today)
  const lead = `With ${start} as the start,`
  const lines: string[] = []
  if (weekThen < 1) {
    const away = daysBetween(today, to)
    const now = weekNow >= 1 ? `; today is in week ${weekNow} now` : ''
    lines.push(`${lead} week 1 would be ${away} ${away === 1 ? 'day' : 'days'} away${now}.`)
  } else if (weekNow < 1) {
    lines.push(`${lead} today would be in week ${weekThen}; the program hasn’t started yet.`)
  } else {
    const deload = deloadThen && !deloadNow ? ' That makes this a deload week.' : deloadNow && !deloadThen ? ' This would stop being a deload week.' : ''
    lines.push(`${lead} today would be in week ${weekThen}, not week ${weekNow}.${deload}`)
  }
  if (stopsToday) lines.push(`Something is already logged, and Today would have no session until ${start}.`)
  if (movesDropped === 1) lines.push('1 session move would be dropped, since it is for a week before the new week 1. Changing the date back won’t bring it back.')
  else if (movesDropped > 1) lines.push(`${movesDropped} session moves would be dropped, since they are for weeks before the new week 1. Changing the date back won’t bring them back.`)
  if (phaseWeekLost) lines.push('This phase was entered before the new week 1, so it would count from week 1. Changing the date back won’t undo that.')
  return lines
}

/**
 * What the reset confirm says about the last export: `lead` when the phone holds something the file
 * lacks (with the way to Export offered), otherwise the quieter `line`.
 */
export function resetStakes(cover: ExportCover, lastExportedAt: IsoDateTime | undefined, today: IsoDate, timeZone: string): { lead: string | null; line: string | null; offerExport: boolean } {
  const last = lastExportWords(lastExportedAt, today, timeZone)
  if (cover === 'never-exported') return { lead: 'No export from this phone yet, so this is the only copy.', line: null, offerExport: true }
  if (cover === 'behind') return { lead: `${last} What was logged since then isn’t in that file.`, line: null, offerExport: true }
  if (cover === 'covered') return { lead: null, line: `${last} Anything logged or changed after that file was written isn’t in it.`, offerExport: false }
  return { lead: null, line: last, offerExport: false }
}

/** "a", "a and b", "a, b and c". */
function listWords(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`
}

/** The readings and questionnaires the counts line leaves out, which a reset erases too; null with none. */
export function alsoErasedWords(counts: BackupSummary['counts']): string | null {
  const words = (['vo2Readings', 'koosEntries', 'aclRsiEntries'] as const)
    .filter((table) => counts[table] > 0)
    .map((table) => `${counts[table]} ${counts[table] === 1 ? TABLE_WORDS[table].one : TABLE_WORDS[table].many}`)
  return words.length === 0 ? null : `Plus ${listWords(words)}.`
}

/** What an import would erase, with the newest day lost when there is one; null when it loses nothing. */
export function importLossWords(lost: readonly { table: BackupTable; count: number }[], newest: IsoDate | null, today: IsoDate): string | null {
  const words = lostWords(lost)
  if (words === null || newest === null) return words
  return `${words} The newest is from ${dayWords(newest, today)}.`
}

export const IMPORT_KEEP_FIRST = 'There is no undo. To keep a copy of these, tap Export JSON in the section above first.'
