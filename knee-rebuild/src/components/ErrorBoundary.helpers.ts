import type { Route } from '../app/router.ts'

/**
 * Each route's screen by the words its title or its button on More uses. A record over every route
 * name: a new route without a name fails to compile instead of a fallback that names nothing.
 */
export const SCREEN_NAMES: Readonly<Record<Route['name'], string>> = {
  today: 'Today',
  session: 'Session runner',
  morning: 'Morning check',
  run: 'Log a run',
  week: 'Week',
  progress: 'Progress',
  gates: 'Gates',
  program: 'Program',
  settings: 'Settings',
  more: 'More',
  locations: 'Where you train',
  location: 'Location editor',
  'new-location': 'New location',
  'next-update': 'For the next program update',
  preview: 'Session preview',
  strava: 'Import from Strava',
  health: 'Import from Apple Health',
  koos: 'KOOS',
  'acl-rsi': 'ACL-RSI',
  welcome: 'Set up Knee Rebuild',
}

export interface CrashWords {
  title: string
  sentence: string
  /** The way out, over the Today and Reload buttons. */
  next: string
}

/**
 * What shows when a screen throws while it renders (a row it can't read, a bug), instead of a blank
 * app: the screen by name and a sentence in words. Never the error's message or its stack: those
 * are for the console, and say nothing Shawn can act on. A render that throws writes nothing, so
 * what was saved before it is still on the phone. `null` is the app itself, outside any screen.
 */
export function crashWords(screen: Route['name'] | null): CrashWords {
  const where = screen === null ? 'in the app' : `on the ${SCREEN_NAMES[screen]} screen`
  return {
    title: `${screen === null ? 'The app' : SCREEN_NAMES[screen]} stopped`,
    sentence: `Something ${where} went wrong, so it stopped rather than show you something wrong. Everything already saved stays on this phone.`,
    next: 'Go to Today, or reload the app.',
  }
}

/**
 * What the app says when storage can't be opened at launch (the phone refused it, or a build reads
 * a stored row it doesn't know: a rollback past a version, PROGRAM-QUESTIONS 132), with the way on:
 * Reload, or, once the service worker has a new version waiting, Reload now to bring it in, so a
 * build that can't read storage is replaced from the screen itself, not by force-quitting the app.
 */
export function storageFailedWords(reason: string, updateReady: boolean): CrashWords {
  return {
    title: 'Storage could not be opened',
    sentence: `The app keeps everything on this phone, and the phone refused: ${reason}. Private browsing blocks it on iOS; open the app from the home screen icon instead.`,
    next: updateReady
      ? 'A new version is ready, and it may read storage where this one can’t. Reload now brings it in; everything already saved stays on this phone.'
      : 'Reload tries again. Everything already saved stays on this phone.',
  }
}

/**
 * What shows when the app's own code could not be fetched or started at launch (a chunk that failed
 * to load on a weak connection, or one a deploy replaced while the page was open): a sentence in
 * words and Reload, instead of a blank screen. Nothing has rendered, so nothing was written and
 * there is no Today to go to. Never the error's message: that is for the console.
 */
export function bootFailedWords(iosApp = false): CrashWords {
  // The iPhone app carries its code with it: nothing is fetched and no connection helps, so it says what is true there.
  if (iosApp) {
    return {
      title: 'The app did not load',
      sentence: 'The app’s code did not start, so it has not opened. Everything already saved stays on this phone.',
      next: 'Reload tries again. If it stays like this, install the app again from Xcode: installing over it keeps the log.',
    }
  }
  return {
    title: 'The app did not load',
    sentence: 'Part of the app could not be fetched, so it has not opened. Everything already saved stays on this phone.',
    next: 'Reload tries again. After an update the first load needs a connection.',
  }
}

/** Over the export offered where the whole app stopped: what the button does, before it is tapped. */
export const RESCUE_EXPORT_NOTE = 'Export JSON saves everything on this phone to one file, to keep a copy somewhere else before anything else is tried.'

export type RescueExportOutcome =
  | { kind: 'shared' | 'saving'; name: string }
  | { kind: 'closed' | 'needs-tap' }
  | { kind: 'share-failed' | 'share-retry' | 'nothing'; reason: unknown }

/**
 * What became of the file exported from the screen where the app stopped (hardening rob-2), in the
 * words Settings' Export uses for the same outcomes. A reason is the phone's own, for a failure the
 * user can act on (storage that would not open); never a stack.
 */
export function rescueExportWords(outcome: RescueExportOutcome): string {
  const reason = (error: unknown): string => {
    const text = error instanceof Error ? error.message : String(error)
    return text.trim().length > 0 ? text.trim() : 'no reason was given'
  }
  switch (outcome.kind) {
    case 'shared':
      return `${outcome.name} went to the share sheet. Keep it off this phone: in Files on iCloud Drive, or on a Mac.`
    case 'saving':
      return `${outcome.name} is saving to Downloads. Keep a copy off this phone: in Files on iCloud Drive, or on a Mac.`
    case 'closed':
      return 'Not exported: the share sheet closed before the file went anywhere. Share the file again when ready.'
    case 'needs-tap':
      return 'The phone wants a fresh tap before it shares. Tap Share the file again.'
    case 'share-failed':
      return `The share sheet failed (${reason(outcome.reason)}). Save the file with the link instead.`
    case 'share-retry':
      // The iPhone app: no link to fall back on, so the same button again (Settings' Export says the same).
      return `The share sheet failed (${reason(outcome.reason)}). Tap Share the file again.`
    case 'nothing':
      return `Nothing was exported (${reason(outcome.reason)}).`
  }
}

/** Over the list of stored rows the file keeps as they are (Settings' Export says the same). */
export function unreadableRowsWords(count: number): string {
  return `${count === 1 ? 'One row' : `${count} rows`} on this phone no longer read as the app stores them. The file keeps them as they are, but importing it would be refused until they are fixed:`
}
