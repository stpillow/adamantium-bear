import { stravaDisconnect } from './strava.ts'

/*
 * The PWA's side of accounts (M-U2; PROGRAM-QUESTIONS 220, 225): three calls to its own /api/auth
 * function (never to anyone else, so the CSP's connect-src 'self' holds): the account check at launch,
 * on reconnect and when Settings opens, online only, and Redeem and Sign out on a tap (a Redeem that
 * got no answer in time asks the check once more: see `redeem`). The last answer
 * is kept in this phone's local storage. Since M-U3 it also sets the engine mode
 * (src/rules/engineMode.ts, read through src/app/mode.ts): a change notifies the listeners
 * (`subscribeAccount`), and the next render runs in the mode it decides. Nothing about using the app
 * offline waits on it. Fetch, storage and the online flag are passed in, so the tests run without a browser.
 *
 * Every call carries a deadline (hardening rob-4): fetch has no timeout of its own, and a phone that
 * reports online with no working network (a gym basement) would otherwise wait without end. A call
 * that runs out of time reads as a failed one: the kept answer for the check, a sentence for a tap.
 */

const BASE = '/api/auth'
const CACHE_KEY = 'knee-rebuild:account'

export type Role = 'admin' | 'tester'

export interface AccountAnswer {
  configured: boolean
  signedIn: boolean
  name?: string
  role?: Role
  problem?: 'setup' | 'unavailable'
}

/** How long the account check waits for the function before the kept answer stands. */
export const CHECK_TIMEOUT_MS = 8_000
/** How long a tap (Redeem, Sign out and the Strava calls Sign out makes) waits. A Redeem that runs out is followed by one account check, so its button can stay busy for this plus `CHECK_TIMEOUT_MS`. */
export const ACTION_TIMEOUT_MS = 10_000

export interface AccountIo {
  fetch: typeof fetch
  storage: () => Pick<Storage, 'getItem' | 'setItem'> | null
  online: () => boolean
  /** A signal that aborts after this many milliseconds, or none on an engine that can't make one. */
  deadline: (ms: number) => AbortSignal | undefined
}

/**
 * A signal that aborts after `ms`: `AbortSignal.timeout` where the engine has it (iOS 16 on), else an
 * AbortController on a timer of its own, aborted with the same TimeoutError. An engine with neither
 * gets no signal, and the call goes out as it did before deadlines.
 */
export function timeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms)
  if (typeof AbortController === 'undefined') return undefined
  const controller = new AbortController()
  setTimeout(() => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms)
  return controller.signal
}

/** `fetcher` with a deadline on every call that brings no signal of its own. */
/** One signal that ends when either does; where the engine can't join two (no AbortSignal.any), this call's own deadline. */
function sooner(own: AbortSignal | undefined, theirs: AbortSignal | undefined): AbortSignal | undefined {
  if (!own || !theirs) return own ?? theirs
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([own, theirs]) : own
}

function within(io: Pick<AccountIo, 'fetch' | 'deadline'>, ms: number): { fetch: typeof fetch; timedOut: () => boolean } {
  const signals: AbortSignal[] = []
  return {
    fetch: (input, init) => {
      // This call's own deadline always applies: a caller that brings a signal of its own (the Strava
      // client's longer wait, on Sign out's revoke) is ended by whichever runs out first, never by its own alone.
      const own = io.deadline(ms)
      if (own) signals.push(own)
      const signal = sooner(own, init?.signal ?? undefined)
      return io.fetch(input, signal ? { ...init, signal } : init)
    },
    // Asked of the signal, not of the error: engines differ on what a timed-out fetch rejects with.
    timedOut: () => signals.some((signal) => signal.aborted),
  }
}

const defaultIo: AccountIo = {
  deadline: timeoutSignal,
  // Wrapped: a bare `fetch` called as a method of this object throws "Illegal invocation".
  fetch: (input, init) => fetch(input, init),
  storage: () => {
    try {
      return window.localStorage
    } catch {
      return null
    }
  },
  online: () => navigator.onLine,
}

/** Reads a server answer defensively: only the fields and values the function sends. */
export function readAnswer(body: unknown): AccountAnswer | null {
  if (typeof body !== 'object' || body === null) return null
  const b = body as Record<string, unknown>
  if (typeof b.configured !== 'boolean') return null
  const answer: AccountAnswer = { configured: b.configured, signedIn: b.signedIn === true }
  if (answer.signedIn) {
    if (typeof b.name !== 'string' || b.name === '' || b.name.length > 40 || (b.role !== 'admin' && b.role !== 'tester')) return null
    answer.name = b.name
    answer.role = b.role
  }
  if (b.problem === 'setup' || b.problem === 'unavailable') answer.problem = b.problem
  return answer
}

/** The kept answer as stored, or null (none, or storage that can't be read); never throws. The engine mode's snapshot: a string compares by value. */
export function keptRaw(io: Pick<AccountIo, 'storage'> = defaultIo): string | null {
  try {
    return io.storage()?.getItem(CACHE_KEY) ?? null
  } catch {
    return null
  }
}

/** The kept answer, read defensively, or null. */
export function keptAccount(io: Pick<AccountIo, 'storage'> = defaultIo): AccountAnswer | null {
  return parseKept(keptRaw(io))
}

/** A stored answer read back: only the fields and values the function sends, else null. */
export function parseKept(raw: string | null): AccountAnswer | null {
  if (raw === null || raw === '') return null
  try {
    return readAnswer(JSON.parse(raw))
  } catch {
    return null
  }
}

function cached(io: AccountIo): AccountAnswer | null {
  return keptAccount(io)
}

const listeners = new Set<() => void>()

/** Called after each change to the kept answer, in this context; returns the unsubscribe. */
export function subscribeAccount(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Whether an answer may replace the kept one. A `configured:false` never replaces a kept
 * `configured:true` (M-U3 review A): a deployment that lost its accounts variables, or a preview
 * without them, must not hand the engine to a tester's phone. The recovery is to clear the site's data.
 */
export function replacesKept(kept: AccountAnswer | null, answer: AccountAnswer): boolean {
  return !(kept?.configured === true && !answer.configured)
}

function remember(io: AccountIo, answer: AccountAnswer): void {
  try {
    if (!replacesKept(cached(io), answer)) return
    const storage = io.storage()
    if (!storage) return
    storage.setItem(CACHE_KEY, JSON.stringify(answer))
  } catch {
    // Private browsing or storage full: the next check asks the server again.
    return
  }
  for (const listener of listeners) listener()
}

/** The body as JSON when the function answered (no function, in a static preview, answers HTML). */
async function jsonOf(res: Response): Promise<unknown> {
  if (!(res.headers.get('content-type') ?? '').includes('application/json')) return undefined
  return res.json().catch(() => undefined)
}

export interface AccountState {
  answer: AccountAnswer | null
  from: 'server' | 'cache'
  online: boolean
  /**
   * Why a kept answer shows on a phone that says it is online: the check is still being asked
   * (Settings sets this while it waits), it got no answer by its deadline, or the fetch failed.
   * Absent when the function answered, and offline, where nothing is asked.
   */
  check?: 'pending' | 'timed-out' | 'failed'
}

/**
 * The account as the server says, or as it last said. Offline it never fetches. Only an answer from
 * the function replaces the kept one: a failed fetch (an iPhone app can think it is online with no
 * network) or a page with no function (HTML) falls back to what was kept, so it never reads a phone
 * that is signed in as signed out. The check waits `CHECK_TIMEOUT_MS` at most, body included.
 */
export async function accountStatus(io: AccountIo = defaultIo): Promise<AccountState> {
  const online = io.online()
  if (!online) return { answer: cached(io), from: 'cache', online }
  const timed = within(io, CHECK_TIMEOUT_MS)
  try {
    const res = await timed.fetch(`${BASE}?action=me`, { credentials: 'same-origin' })
    const raw = await jsonOf(res)
    const answer = readAnswer(raw)
    if (answer === null) {
      const kept = cached(io)
      // The function answered but couldn't check accounts: what was kept, else say so.
      if (kept === null && typeof raw === 'object' && raw !== null && (raw as { problem?: unknown }).problem === 'unavailable') {
        return { answer: { configured: true, signedIn: false, problem: 'unavailable' }, from: 'server', online }
      }
      // A body that stalled past the deadline reads as no answer too, and is said as timed out.
      return timed.timedOut() ? { answer: kept, from: 'cache', online, check: 'timed-out' } : { answer: kept, from: 'cache', online }
    }
    if (res.ok && !answer.problem) remember(io, answer)
    return { answer, from: 'server', online }
  } catch {
    return { answer: cached(io), from: 'cache', online, check: timed.timedOut() ? 'timed-out' : 'failed' }
  }
}

/** `'timeout'`: no answer by the deadline; `'network'`: the request failed outright. */
export type RedeemResult = { ok: true; answer: AccountAnswer } | { ok: false; status: number | 'network' | 'timeout'; problem?: 'setup' | 'unavailable' }

const post = (fetcher: typeof fetch, action: string, body: unknown) =>
  fetcher(`${BASE}?action=${action}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** Sends a typed code; on success this context is signed in and the answer is kept. Waits `ACTION_TIMEOUT_MS` at most. */
export async function redeemCode(code: string, io: AccountIo = defaultIo): Promise<RedeemResult> {
  const timed = within(io, ACTION_TIMEOUT_MS)
  let res: Response
  try {
    res = await post(timed.fetch, 'redeem', { code })
  } catch {
    return { ok: false, status: timed.timedOut() ? 'timeout' : 'network' }
  }
  const raw = await jsonOf(res)
  // The headers came and the body stalled past the deadline: a timeout, as the check says it, not "the server answered 200".
  if (raw === undefined && timed.timedOut()) return { ok: false, status: 'timeout' }
  const answer = readAnswer(raw)
  if (res.ok && answer?.signedIn) {
    remember(io, answer)
    return { ok: true, answer }
  }
  const named = typeof raw === 'object' && raw !== null ? (raw as { problem?: unknown }).problem : undefined
  const problem = named === 'setup' || named === 'unavailable' ? named : undefined
  return problem ? { ok: false, status: res.status, problem } : { ok: false, status: res.status }
}

/**
 * What Settings calls: `redeemCode`, and after one that timed out, the account asked once. The
 * session cookie rides the answer's headers, so a redeem whose body never arrived may have signed
 * this context in all the same; a sign-in that did land is shown as one, not as a failure with the
 * code field still open. Anything else is the timeout it was.
 */
export async function redeem(code: string, io: AccountIo = defaultIo): Promise<RedeemResult> {
  const result = await redeemCode(code, io)
  if (result.ok || result.status !== 'timeout') return result
  const landed = await accountStatus(io)
  return landed.from === 'server' && landed.answer?.signedIn ? { ok: true, answer: landed.answer } : result
}

/**
 * The calls Sign out makes, in order (PROGRAM-QUESTIONS 216): a connected Strava is revoked at Strava
 * first, while still signed in, so the athlete slot it holds is freed; then this context signs out.
 */
export function signOutSteps(stravaConnected: boolean): ('strava-disconnect' | 'sign-out')[] {
  return stravaConnected ? ['strava-disconnect', 'sign-out'] : ['sign-out']
}

export type SignOutResult = { ok: true; strava: 'revoked' | 'not-confirmed' | 'none' } | { ok: false }

/**
 * Whether this context's Strava is connected, as Sign out needs it: 'unknown' whenever the function's
 * answer doesn't say (a refused gate, a database blip, a server error, no function, a dropped fetch),
 * because sign-out clears the Strava cookie either way, and the words must then send the tester to
 * Strava's own settings rather than say nothing.
 */
export async function stravaConnection(fetcher: typeof fetch): Promise<'connected' | 'not-connected' | 'unknown'> {
  try {
    const res = await fetcher('/api/strava?action=status', { credentials: 'same-origin' })
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) return 'unknown'
    const body = (await res.json().catch(() => null)) as { configured?: unknown; connected?: unknown } | null
    if (body === null || typeof body.configured !== 'boolean' || typeof body.connected !== 'boolean') return 'unknown'
    return body.configured && body.connected ? 'connected' : 'not-connected'
  } catch {
    return 'unknown'
  }
}

/** Each of its calls waits `ACTION_TIMEOUT_MS` at most, the Strava ones included, so a stalled revoke can't hold the sign-out. */
export async function signOut(io: AccountIo = defaultIo): Promise<SignOutResult> {
  const fetcher: typeof fetch = (input, init) => within(io, ACTION_TIMEOUT_MS).fetch(input, init)
  const connection = await stravaConnection(fetcher)
  let strava: 'revoked' | 'not-confirmed' | 'none' = connection === 'unknown' ? 'not-confirmed' : 'none'
  for (const step of signOutSteps(connection === 'connected')) {
    if (step === 'strava-disconnect') {
      strava = await stravaDisconnect(fetcher)
        .then((revoked) => (revoked ? ('revoked' as const) : ('not-confirmed' as const)))
        .catch(() => 'not-confirmed' as const)
      continue
    }
    try {
      const res = await post(fetcher, 'sign-out', {})
      // Any answer from the function cleared this context's cookies (it clears them whatever its gate says).
      if (!(res.headers.get('content-type') ?? '').includes('application/json')) return { ok: false }
    } catch {
      return { ok: false }
    }
  }
  remember(io, { configured: true, signedIn: false })
  return { ok: true, strava }
}
