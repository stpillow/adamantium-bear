import type { RunDraft } from '../rules/stravaImport.ts'

/*
 * The PWA's side of the Strava import: three calls to its own /api/strava function (never to Strava,
 * so the CSP's connect-src 'self' holds), made only when Shawn taps, and the hand-off of one activity
 * to the run logger. What an activity becomes is src/rules/stravaImport.ts's call.
 */

const BASE = '/api/strava'
const DRAFT_KEY = 'knee-rebuild:strava-draft'

export interface StravaStatus {
  configured: boolean
  connected: boolean
  /** When accounts are on (M-U2): why the function wouldn't answer for this phone. */
  account?: 'required' | 'setup' | 'unavailable'
}

const ACCOUNT_REASONS = ['required', 'setup', 'unavailable'] as const

/**
 * How long each call waits before giving up, so the screen never sits on "Checking the connection…" or
 * "Reading Strava…" (a gym basement reports online with no working network). Status talks to no one
 * but the account check. A Check or a Disconnect waits past the function's own limits on Strava (16
 * seconds in api/strava.ts, plus its account check), so the function's sentence arrives first when it
 * has one.
 */
export const STATUS_TIMEOUT_MS = 10_000
export const CALL_TIMEOUT_MS = 25_000
export const TOO_SLOW = 'the app’s server took too long to answer; try again in a minute'

/** The fetch, ended after `ms`; a wait that ran out throws TOO_SLOW in place of the browser's own text. */
async function within(ms: number, fetcher: typeof fetch, url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetcher(url, { credentials: 'same-origin', ...init, signal: AbortSignal.timeout(ms) })
  } catch (e: unknown) {
    if (typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'TimeoutError') throw new ImportFailure('slow', null, TOO_SLOW)
    throw e
  }
}

/**
 * A call to the function that failed, for the screen to put in words (Strava.helpers.ts
 * `importProblemWords`): `said` carries the function's own sentence, `status` an answer that wasn't the
 * function's (a platform page, a body with no sentence), `slow` a wait that ran out. A fetch that
 * failed outright stays the browser's own TypeError.
 */
export class ImportFailure extends Error {
  readonly kind: 'said' | 'status' | 'slow'
  readonly status: number | null
  constructor(kind: 'said' | 'status' | 'slow', status: number | null, message: string) {
    super(message)
    this.name = 'ImportFailure'
    this.kind = kind
    this.status = status
  }
}

async function readJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: unknown }
  if (!res.ok) {
    if (typeof body.error === 'string' && body.error.trim() !== '') throw new ImportFailure('said', res.status, body.error)
    throw new ImportFailure('status', res.status, `the import answered ${res.status}`)
  }
  return body
}

/**
 * Whether this deployment has Strava set up, and whether this phone is connected. Offline, with no
 * function deployed, or with no answer inside the time limit, it reads as not set up. When accounts are on and this phone isn't signed in (or
 * accounts can't be checked), the function's 401 or 503 names why, and that comes back as `account`.
 */
export async function stravaStatus(fetcher: typeof fetch = fetch, timeoutMs = STATUS_TIMEOUT_MS): Promise<StravaStatus> {
  try {
    const res = await within(timeoutMs, fetcher, `${BASE}?action=status`)
    if (!(res.headers.get('content-type') ?? '').includes('application/json')) return { configured: false, connected: false }
    if (res.status === 401 || res.status === 503) {
      const body = (await res.json().catch(() => ({}))) as { account?: unknown }
      const account = ACCOUNT_REASONS.find((r) => r === body.account)
      return account ? { configured: true, connected: false, account } : { configured: false, connected: false }
    }
    if (!res.ok) return { configured: false, connected: false }
    return await readJson<StravaStatus>(res)
  } catch {
    return { configured: false, connected: false }
  }
}

/** The page that starts Strava's consent: a full navigation, so the function can redirect. */
export const STRAVA_CONNECT_URL = `${BASE}?action=connect`

/**
 * What a Check came back with: the list as the function sent it, unchecked (src/rules/stravaImport.ts
 * `readActivities` reads it row by row), or word that this phone's connection is gone (the function
 * has cleared its cookie).
 */
export type ActivitiesAnswer = { kind: 'ok'; activities: unknown } | { kind: 'disconnected'; words: string }

/**
 * The activities since `after`. A 401 that says `connected: false` (never connected, a renewal Strava
 * refused, or a token revoked elsewhere) comes back as `disconnected`, so the screen can offer Connect
 * again without asking the function twice; every other refusal throws its sentence.
 */
export async function stravaActivities(after: number, fetcher: typeof fetch = fetch, timeoutMs = CALL_TIMEOUT_MS): Promise<ActivitiesAnswer> {
  const res = await within(timeoutMs, fetcher, `${BASE}?action=activities&after=${after}`)
  if (res.status === 401) {
    const body = (await res.clone().json().catch(() => ({}))) as { error?: unknown; connected?: unknown }
    if (body.connected === false) return { kind: 'disconnected', words: typeof body.error === 'string' ? body.error : 'Strava is no longer connected; connect again.' }
  }
  // Anything but JSON is not the function's answer: a platform error page, or the app shell where no function is deployed.
  if (!(res.headers.get('content-type') ?? '').includes('application/json')) throw new ImportFailure('status', res.status, `the import answered ${res.status}`)
  return { kind: 'ok', activities: (await readJson<{ activities?: unknown }>(res)).activities }
}

/** Disconnects; true when Strava confirmed the revoke, false when only this phone's cookie went. */
export async function stravaDisconnect(fetcher: typeof fetch = fetch, timeoutMs = CALL_TIMEOUT_MS): Promise<boolean> {
  const body = await readJson<{ revoked?: boolean }>(await within(timeoutMs, fetcher, `${BASE}?action=disconnect`, { method: 'POST' }))
  return body.revoked === true
}

/**
 * Hands one activity to the run logger: kept for this visit only, and taken once. takeDraft doesn't
 * validate, so a draft kept by a pre-phase-2 tab can lack the heart-rate keys (as an older one can
 * lack `rpe`): `formFromDraft` defaults each missing key to null, the rpe/effort precedent
 * (src/screens/RunLogger.helpers.ts).
 */
export function handDraft(draft: RunDraft): void {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Private browsing: the logger opens empty; the Strava screen still lists the activity.
  }
}

export function takeDraft(): RunDraft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY)
    window.sessionStorage.removeItem(DRAFT_KEY)
    return raw ? (JSON.parse(raw) as RunDraft) : null
  } catch {
    return null
  }
}
