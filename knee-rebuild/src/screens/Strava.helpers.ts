import { ImportFailure, type StravaStatus } from '../app/strava.ts'
import type { Candidate } from '../rules/stravaImport.ts'
import { milesWords, timeWords } from './RunLogger.helpers.ts'
import { runLabel, shortDateWords } from './Today.helpers.ts'

/** Why Strava waits on an account (M-U2), in words. */
const ACCOUNT_NEEDED = {
  required: 'Strava needs an account on this app first. Enter your invite code in Settings, under Account, then come back.',
  setup: 'Accounts are half set up on this deployment, so Strava is closed for now.',
  unavailable: 'The account check didn’t answer. Try again in a minute.',
} as const

export function accountNeededWords(account: NonNullable<StravaStatus['account']>): string {
  return ACCOUNT_NEEDED[account]
}

/** The status once this phone's connection is gone (a Disconnect, or a Check the function answered with `connected: false`): set up, not connected, so Connect shows. */
export const DISCONNECTED: StravaStatus = { configured: true, connected: false }

/** Which of the screen's four panels shows: an account first, then not set up, connect, or connected. */
export function stravaPanel(status: StravaStatus): 'account' | 'not-set-up' | 'connect' | 'connected' {
  if (status.account) return 'account'
  if (!status.configured) return 'not-set-up'
  return status.connected ? 'connected' : 'connect'
}

/** What came back from Strava's consent page, in words (the function's `?result=`). */
export function resultWords(result: string | undefined): string | null {
  switch (result) {
    case undefined:
      return null
    case 'connected':
      return 'Connected to Strava.'
    case 'denied':
      return 'Strava was not connected: the consent page was declined.'
    case 'scope':
      return 'Strava was not connected: reading your activities was left unticked, and the import needs it. Connect again and leave it ticked.'
    case 'state':
      return 'Strava was not connected: the sign-in came back without the check this app sent. Connect again from this screen.'
    case 'account':
      return ACCOUNT_NEEDED.required
    case 'account-setup':
      return ACCOUNT_NEEDED.setup
    case 'unavailable':
      return ACCOUNT_NEEDED.unavailable
    default:
      return 'Strava was not connected: it would not hand over access. Try again in a minute.'
  }
}

/**
 * The line the screen prints for `?result=`: resultWords, while it is still true of the status.
 * "Connected to Strava." is said only while this phone is connected; a failed try is said only until
 * it is; and neither is said once the connection has ended on this visit (`ended`: the disconnect
 * sentence stands alone). A refusal the account panel below already says in the same words (a connect
 * refused for an account, then a status still asking for one) is said once.
 */
export function resultLine(result: string | undefined, status: StravaStatus, ended = false): string | null {
  const came = resultWords(result)
  if (came === null || ended) return null
  if (result === 'connected') return status.connected ? came : null
  if (status.connected) return null
  return status.account && came === accountNeededWords(status.account) ? null : came
}

/** What Save waits on (max pain, and the effort when Strava had none), and what was filled in by default for him to check. */
export function needsWords(needs: readonly string[], guessed: readonly 'type'[] = []): string {
  const waits = needs.length === 0 ? 'Nothing to fill in.' : `${needs.join(' and ').replace(/^./, (c) => c.toUpperCase())} to rate before it saves.`
  const checks = guessed.map(() => 'the run type is a guess')
  return checks.length === 0 ? waits : `${waits} Check it: ${checks.join(' and ')}.`
}

/** A sentence with exactly one period at its end, whatever it came with. */
function oneSentence(text: string): string {
  return `${text.trim().replace(/[.\s]+$/, '')}.`
}

/**
 * Why a Check or a Disconnect failed, in plain words with what to do next. The function's own sentence
 * is passed through (one period, not two); a fetch that failed outright is the phone not reaching the
 * server; a wait that ran out and an answer that wasn't the function's each get a sentence. The
 * browser's own error text ("Failed to fetch", "Load failed", "e is not iterable") is never shown.
 */
export function importProblemWords(error: unknown, online: boolean, action: 'read' | 'disconnect'): string {
  const what = action === 'read' ? 'Strava could not be read.' : 'Strava was not disconnected.'
  return `${what} ${problemDetail(error, online)}`
}

function problemDetail(error: unknown, online: boolean): string {
  if (error instanceof ImportFailure) {
    if (error.kind === 'said') return oneSentence(error.message)
    if (error.kind === 'slow') return 'The app’s server took too long to answer. Try again in a minute.'
    return error.status === null ? 'The import didn’t answer properly. Try again in a minute.' : `The import didn’t answer properly (${error.status}). Try again in a minute.`
  }
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined
  if (name === 'TypeError' || name === 'AbortError') {
    return online ? 'This phone couldn’t reach the app’s server. Check the connection and try again.' : 'This phone is offline. Try again once it has a connection.'
  }
  return 'Something went wrong on this phone. Try again in a minute.'
}

/** How many of Strava's activities couldn't be read and were left out of the list, in words; null when every one read. */
export function droppedWords(dropped: number): string | null {
  if (dropped <= 0) return null
  return dropped === 1 ? '1 activity could not be read and was left out.' : `${dropped} activities could not be read and were left out.`
}

/**
 * What the last Check found, as the lines of the screen's status message under the button (WCAG 2.2
 * SC 4.1.3): none before a Check; how many activities are listed, or that nothing is new; and how many
 * rows were left out unread. "Nothing new" is only said when nothing was left out.
 */
export function checkOutcomeWords(found: number | null, dropped: number): string[] {
  if (found === null) return []
  const left = droppedWords(dropped)
  if (found === 0) return [left ?? 'Nothing new: every activity in those days is already logged.']
  return [found === 1 ? '1 activity found.' : `${found} activities found.`, ...(left ? [left] : [])]
}

/** After Disconnect: whether Strava confirmed it, and where to remove the app by hand when it didn't. */
export function disconnectWords(revoked: boolean): string {
  return revoked
    ? 'Disconnected: this app can no longer read your Strava.'
    : 'Disconnected here, but Strava did not confirm it. To be sure, remove the app under Strava, Settings, My Apps.'
}

/** One line for an activity: its day, its name, and what it would log as. */
export function candidateWords(c: Candidate): { title: string; detail: string } {
  switch (c.kind) {
    case 'run': {
      const d = c.draft
      const what = d.miles > 0 ? `${runLabel(d.type)}, ${milesWords(d.miles)}, ${timeWords(d.minutes)}` : `${runLabel(d.type)}, ${timeWords(d.minutes)}`
      return { title: `${shortDateWords(d.date)} · ${d.notes || 'Strava activity'}`, detail: `${what}. ${needsWords(c.needs, c.guessed)}` }
    }
    case 'lift':
      return { title: `${shortDateWords(c.date)} · ${c.name}`, detail: 'A strength session: log it from that day’s preview, with its sets.' }
    case 'skip':
      return { title: `${shortDateWords(c.date)} · ${c.name}`, detail: `Left out. ${c.reason}` }
  }
}
