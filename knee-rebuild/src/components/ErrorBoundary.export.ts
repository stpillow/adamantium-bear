import { shareFile } from '../app/shareFile.ts'
import { IS_IOS_APP } from '../app/shell.ts'
import { exportBackup } from '../db/backup.ts'
import { getTimeZoneSetting } from '../db/repo.ts'
import { backupFileName, backupText, exportDay, summarize } from '../rules/backup.ts'
import { holdsLine, shareFailure, shareRoute } from '../screens/Settings.helpers.ts'

/*
 * The export behind the screen where the whole app stopped (hardening rob-2): the same file
 * Settings' Export writes, by the same functions. It lives in the app's chunk with everything else
 * that reads storage and is handed to the fallback (`exporter`), so the error boundary main.tsx loads
 * first imports none of it and can always render.
 *
 * It reads; it writes nothing. Settings records an export in a stamp (`markExported`), which reads
 * the settings row through its schema: the row that may be why the app stopped. So no stamp here,
 * and Today's export reminder is left as it was.
 */

export interface RescueFile {
  file: File
  name: string
  /** What the file holds, in Settings' words. */
  holds: string
  /** Rows that wouldn't import back as they are, in words; kept in the file all the same. */
  unreadable: string[]
  route: 'share' | 'download'
}

/** Everything the phone holds, as one file dated today in the stored time zone; throws when storage can't be read. */
export async function prepareRescueFile(now: Date): Promise<RescueFile> {
  const exportedAt = now.toISOString()
  const { backup, unreadable } = await exportBackup(exportedAt)
  const { zone } = await getTimeZoneSetting()
  const name = backupFileName(exportDay(exportedAt, zone))
  const file = new File([backupText(backup)], name, { type: 'application/json' })
  // The iPhone app shares through iOS itself (src/app/shareFile.ts), as Settings' Export does: its web view has nowhere to download to.
  return { file, name, holds: holdsLine(summarize(backup)), unreadable, route: IS_IOS_APP ? 'share' : shareRoute(typeof navigator === 'undefined' ? undefined : navigator, file) }
}

/** Hands the file to the share sheet; how it ended, with the error when the sheet itself failed. */
export async function shareRescueFile(file: File): Promise<{ kind: 'shared' | 'closed' | 'needs-tap' } | { kind: 'failed'; reason: unknown }> {
  try {
    // The file alone: with words beside it, some share targets keep the words and drop the file.
    await shareFile(file)
    return { kind: 'shared' }
  } catch (e) {
    const failure = shareFailure(e)
    return failure === 'failed' ? { kind: 'failed', reason: e } : { kind: failure }
  }
}

/** What the fallback needs to export: handed to ErrorBoundary and RescueExport by App.tsx. */
export interface RescueExporter {
  /** Whether a download link can stand in when the share sheet fails: not in the iPhone app. */
  downloads: boolean
  prepare: (now: Date) => Promise<RescueFile>
  share: (file: File) => Promise<{ kind: 'shared' | 'closed' | 'needs-tap' } | { kind: 'failed'; reason: unknown }>
}

export const rescueExporter: RescueExporter = { downloads: !IS_IOS_APP, prepare: prepareRescueFile, share: shareRescueFile }
