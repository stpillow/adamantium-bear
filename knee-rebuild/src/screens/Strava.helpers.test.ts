import { describe, expect, it } from 'vitest'
import { ImportFailure } from '../app/strava.ts'
import { joinTime } from './RunLogger.helpers.ts'
import { DISCONNECTED, accountNeededWords, candidateWords, checkOutcomeWords, disconnectWords, droppedWords, importProblemWords, needsWords, resultLine, resultWords, stravaPanel } from './Strava.helpers.ts'

describe('resultWords', () => {
  it('says what came back from the consent page', () => {
    expect(resultWords(undefined)).toBeNull()
    expect(resultWords('connected')).toBe('Connected to Strava.')
    expect(resultWords('scope')).toMatch(/left unticked/)
    expect(resultWords('state')).toMatch(/Connect again/)
    expect(resultWords('token')).toMatch(/Try again/)
  })
})

describe('needsWords', () => {
  it('says what Save waits on, and what was filled in by default to check', () => {
    expect(needsWords(['max pain'])).toBe('Max pain to rate before it saves.')
    expect(needsWords(['max pain', 'effort'])).toBe('Max pain and effort to rate before it saves.')
    expect(needsWords(['max pain'], ['type'])).toBe('Max pain to rate before it saves. Check it: the run type is a guess.')
    expect(needsWords([])).toBe('Nothing to fill in.')
  })
})

describe('disconnectWords', () => {
  it('says whether Strava confirmed the disconnect, and where to finish it by hand', () => {
    expect(disconnectWords(true)).toMatch(/can no longer read/)
    expect(disconnectWords(false)).toMatch(/My Apps/)
  })
})

describe('importProblemWords', () => {
  const said = (text: string, status = 502) => new ImportFailure('said', status, text)

  it('passes the function’s own sentence through with exactly one period (it used to print "Strava answered 401..")', () => {
    expect(importProblemWords(said('Strava answered 500.'), true, 'read')).toBe('Strava could not be read. Strava answered 500.')
    expect(importProblemWords(said('Strava’s rate limit is reached; try again in 15 minutes.', 429), true, 'read')).toBe('Strava could not be read. Strava’s rate limit is reached; try again in 15 minutes.')
    expect(importProblemWords(said('Sign in on this phone first: Settings, Account.', 401), true, 'disconnect')).toBe('Strava was not disconnected. Sign in on this phone first: Settings, Account.')
    expect(importProblemWords(said('No period at the end'), true, 'read')).toBe('Strava could not be read. No period at the end.')
    expect(importProblemWords(said('  Two periods and a space..  '), true, 'read')).toBe('Strava could not be read. Two periods and a space.')
    for (const text of ['Strava answered 401.', 'Not connected to Strava.', 'x']) expect(importProblemWords(said(text), true, 'read')).not.toMatch(/\.\./)
  })

  it('says a network failure in plain words, never the browser’s own text', () => {
    const reach = 'This phone couldn’t reach the app’s server. Check the connection and try again.'
    // Chromium's and WebKit's words for the same failure.
    expect(importProblemWords(new TypeError('Failed to fetch'), true, 'read')).toBe(`Strava could not be read. ${reach}`)
    expect(importProblemWords(new TypeError('Load failed'), true, 'disconnect')).toBe(`Strava was not disconnected. ${reach}`)
    expect(importProblemWords(new DOMException('The user aborted a request.', 'AbortError'), true, 'read')).toBe(`Strava could not be read. ${reach}`)
    expect(importProblemWords(new TypeError('Failed to fetch'), false, 'read')).toBe('Strava could not be read. This phone is offline. Try again once it has a connection.')
  })

  it('says a wait that ran out, and an answer that wasn’t the function’s, each in its own sentence', () => {
    expect(importProblemWords(new ImportFailure('slow', null, 'the app’s server took too long to answer; try again in a minute'), true, 'read')).toBe(
      'Strava could not be read. The app’s server took too long to answer. Try again in a minute.',
    )
    expect(importProblemWords(new ImportFailure('status', 504, 'the import answered 504'), true, 'read')).toBe('Strava could not be read. The import didn’t answer properly (504). Try again in a minute.')
    expect(importProblemWords(new ImportFailure('status', null, 'the import answered without a list'), true, 'read')).toBe('Strava could not be read. The import didn’t answer properly. Try again in a minute.')
  })

  it('never repeats an unexpected error’s own text', () => {
    for (const e of [new Error('e is not iterable'), new RangeError('Cannot read properties of undefined (reading \'slice\')'), 'a string', null, undefined, { message: 'x' }]) {
      expect(importProblemWords(e, true, 'read')).toBe('Strava could not be read. Something went wrong on this phone. Try again in a minute.')
    }
  })
})

describe('droppedWords', () => {
  it('says how many activities couldn’t be read, and nothing when all could', () => {
    expect(droppedWords(0)).toBeNull()
    expect(droppedWords(1)).toBe('1 activity could not be read and was left out.')
    expect(droppedWords(3)).toBe('3 activities could not be read and were left out.')
  })
})

describe('checkOutcomeWords: what a Check found, for the status line under the button', () => {
  it('is empty before any Check', () => {
    expect(checkOutcomeWords(null, 0)).toEqual([])
    expect(checkOutcomeWords(null, 3)).toEqual([])
  })
  it('says how many activities were found, in words', () => {
    expect(checkOutcomeWords(1, 0)).toEqual(['1 activity found.'])
    expect(checkOutcomeWords(3, 0)).toEqual(['3 activities found.'])
    expect(checkOutcomeWords(3, 2)).toEqual(['3 activities found.', '2 activities could not be read and were left out.'])
  })
  it('says nothing is new only when nothing was left out unread', () => {
    expect(checkOutcomeWords(0, 0)).toEqual(['Nothing new: every activity in those days is already logged.'])
    expect(checkOutcomeWords(0, 1)).toEqual(['1 activity could not be read and was left out.'])
  })
})

describe('candidateWords', () => {
  it('names a run by day and name, with its miles and time', () => {
    const words = candidateWords({ kind: 'run', activityId: '1', draft: { date: '2026-11-05', type: 'easy', miles: 3.11, minutes: joinTime(27, 13), rpe: null, avgHr: null, maxHr: null, stravaUrl: 'https://www.strava.com/activities/1', notes: 'Morning Run' }, needs: ['max pain', 'effort'], guessed: [] })
    expect(words).toEqual({ title: 'Thursday Nov 5 · Morning Run', detail: 'Run: easy, 3.11 miles, 27:13. Max pain and effort to rate before it saves.' })
  })
  it('gives a swap its time only, and a strength or left-out activity its reason', () => {
    expect(candidateWords({ kind: 'run', activityId: '1', draft: { date: '2026-11-05', type: 'rower-swap', miles: 0, minutes: 30, rpe: 3, avgHr: null, maxHr: null, stravaUrl: '', notes: '' }, needs: ['max pain'], guessed: [] }).detail).toBe('Rower swap, 30 minutes. Max pain to rate before it saves.')
    expect(candidateWords({ kind: 'lift', activityId: '2', date: '2026-11-05', name: 'Lift' }).detail).toMatch(/preview/)
    expect(candidateWords({ kind: 'skip', activityId: '3', date: '2026-11-05', name: 'Commute', reason: 'Ride isn’t a run.' }).detail).toBe('Left out. Ride isn’t a run.')
  })
})

describe('accounts (M-U2)', () => {
  it('stravaPanel puts an account first, then set-up, connect and connected', () => {
    expect(stravaPanel({ configured: true, connected: false, account: 'required' })).toBe('account')
    expect(stravaPanel({ configured: false, connected: false })).toBe('not-set-up')
    expect(stravaPanel({ configured: true, connected: false })).toBe('connect')
    expect(stravaPanel({ configured: true, connected: true })).toBe('connected')
  })
  it('a connection the function says is gone shows the Connect panel again', () => {
    expect(DISCONNECTED).toEqual({ configured: true, connected: false })
    expect(stravaPanel(DISCONNECTED)).toBe('connect')
  })
  it('says in words that an account is needed, half set up, or can’t be checked', () => {
    expect(accountNeededWords('required')).toBe('Strava needs an account on this app first. Enter your invite code in Settings, under Account, then come back.')
    expect(accountNeededWords('setup')).toBe('Accounts are half set up on this deployment, so Strava is closed for now.')
    expect(accountNeededWords('unavailable')).toBe('The account check didn’t answer. Try again in a minute.')
  })
  it('connect sent back for an account says so', () => {
    expect(resultWords('account')).toBe(accountNeededWords('required'))
    expect(resultWords('account-setup')).toBe(accountNeededWords('setup'))
    expect(resultWords('unavailable')).toBe(accountNeededWords('unavailable'))
  })
  it('resultLine says a refused connect once: the account panel already carries the same sentence', () => {
    const signedOut = { configured: true, connected: false, account: 'required' as const }
    const down = { configured: true, connected: false, account: 'unavailable' as const }
    expect(resultLine('account', signedOut)).toBeNull()
    expect(resultLine('unavailable', down)).toBeNull()
    expect(resultLine('account-setup', { configured: true, connected: false, account: 'setup' })).toBeNull()
    // Different news is still said: the panel's reason differs, or there is no account panel any more.
    expect(resultLine('account', down)).toBe(accountNeededWords('required'))
    expect(resultLine('unavailable', { configured: true, connected: false })).toBe(accountNeededWords('unavailable'))
    expect(resultLine('connected', { configured: true, connected: true })).toBe('Connected to Strava.')
    expect(resultLine('denied', signedOut)).toBe(resultWords('denied'))
    expect(resultLine(undefined, signedOut)).toBeNull()
  })
  it('resultLine never outlives the state it described', () => {
    const connected = { configured: true, connected: true }
    const notConnected = { configured: true, connected: false }
    // "Connected" is only said while this phone is connected: not after a Disconnect, a reload, or a status that disagrees.
    expect(resultLine('connected', connected)).toBe('Connected to Strava.')
    expect(resultLine('connected', notConnected)).toBeNull()
    expect(resultLine('connected', { configured: false, connected: false })).toBeNull()
    expect(resultLine('connected', { configured: true, connected: false, account: 'required' })).toBeNull()
    // A failed try is old news once the phone is connected.
    for (const failed of ['denied', 'scope', 'state', 'token', 'account', 'unavailable', 'anything-else']) {
      expect(resultLine(failed, connected), failed).toBeNull()
      expect(resultLine(failed, notConnected), failed).toBe(resultWords(failed))
    }
    // Once the connection has ended on this visit, that sentence stands alone.
    expect(resultLine('connected', connected, true)).toBeNull()
    expect(resultLine('connected', notConnected, true)).toBeNull()
    expect(resultLine('denied', notConnected, true)).toBeNull()
  })
})
