import { describe, expect, it } from 'vitest'
import { CALL_TIMEOUT_MS, ImportFailure, STATUS_TIMEOUT_MS, TOO_SLOW, stravaActivities, stravaDisconnect, stravaStatus } from './strava.ts'

/** A stand-in for the app's own function: one answer, and the calls made. */
function answer(status: number, body: unknown, type = 'application/json') {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } })
  }) as typeof fetch
  return { fetcher, calls }
}

describe('stravaStatus', () => {
  it('passes the function’s answer through', async () => {
    expect(await stravaStatus(answer(200, { configured: true, connected: true }).fetcher)).toEqual({ configured: true, connected: true })
  })
  it('reads an account the function asks for: signed out, half set up, or not checkable', async () => {
    expect(await stravaStatus(answer(401, { error: 'x', account: 'required' }).fetcher)).toEqual({ configured: true, connected: false, account: 'required' })
    expect(await stravaStatus(answer(503, { error: 'x', account: 'setup' }).fetcher)).toEqual({ configured: true, connected: false, account: 'setup' })
    expect(await stravaStatus(answer(503, { error: 'x', account: 'unavailable' }).fetcher)).toEqual({ configured: true, connected: false, account: 'unavailable' })
  })
  it('reads anything else as not set up: no function (HTML), another error, an unknown reason, offline', async () => {
    const off = { configured: false, connected: false }
    expect(await stravaStatus(answer(200, '<!doctype html>', 'text/html').fetcher)).toEqual(off)
    expect(await stravaStatus(answer(500, { error: 'x' }).fetcher)).toEqual(off)
    expect(await stravaStatus(answer(401, { account: 'something' }).fetcher)).toEqual(off)
    expect(await stravaStatus((() => Promise.reject(new TypeError('offline'))) as typeof fetch)).toEqual(off)
  })
  it('asks only the app’s own function, with its cookies', async () => {
    const { fetcher, calls } = answer(200, { configured: false, connected: false })
    await stravaStatus(fetcher)
    expect(calls.map((c) => c.url)).toEqual(['/api/strava?action=status'])
    expect(calls[0]?.init?.credentials).toBe('same-origin')
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal)
  })
})

describe('a function that never answers', () => {
  // What fetch does: pending until its signal aborts, then rejecting with the signal's reason.
  const hangs = ((_input: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error)))) as typeof fetch

  it('status stops waiting and reads as not set up, as it does offline, so the screen leaves "Checking the connection…"', async () => {
    expect(await stravaStatus(hangs, 20)).toEqual({ configured: false, connected: false })
  })
  it('a Check stops waiting and says so in words, so the screen leaves "Reading Strava…"', async () => {
    await expect(stravaActivities(0, hangs, 20)).rejects.toThrow(TOO_SLOW)
    expect(TOO_SLOW).toBe('the app’s server took too long to answer; try again in a minute')
  })
  it('a Disconnect stops waiting and says so in words', async () => {
    await expect(stravaDisconnect(hangs, 20)).rejects.toThrow(TOO_SLOW)
  })
  it('each failure says what kind it was, for the screen to put in words', async () => {
    const kind = (p: Promise<unknown>) => p.then(() => 'no failure', (e: unknown) => (e instanceof ImportFailure ? [e.kind, e.status] : 'not an ImportFailure'))
    expect(await kind(stravaActivities(0, hangs, 20))).toEqual(['slow', null])
    expect(await kind(stravaActivities(0, answer(502, { error: 'Strava answered 500.' }).fetcher))).toEqual(['said', 502])
    expect(await kind(stravaActivities(0, answer(500, {}).fetcher))).toEqual(['status', 500])
    expect(await kind(stravaActivities(0, answer(504, '<html>', 'text/html').fetcher))).toEqual(['status', 504])
    expect(await kind(stravaDisconnect(answer(403, { error: 'This only works from inside the app.' }).fetcher))).toEqual(['said', 403])
    // A fetch that failed outright stays the browser's TypeError: the screen reads it as "couldn't reach".
    expect(await kind(stravaActivities(0, (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch))).toBe('not an ImportFailure')
  })
  it('waits long enough for the function’s own time limits to answer first, and never forever', () => {
    expect(STATUS_TIMEOUT_MS).toBe(10_000)
    expect(CALL_TIMEOUT_MS).toBe(25_000)
  })
})

describe('stravaActivities', () => {
  it('hands back the list the function sends, asked of the app’s own function with its cookies', async () => {
    const { fetcher, calls } = answer(200, { activities: [{ id: 1 }] })
    expect(await stravaActivities(1_800_000_000, fetcher)).toEqual({ kind: 'ok', activities: [{ id: 1 }] })
    expect(calls.map((c) => c.url)).toEqual(['/api/strava?action=activities&after=1800000000'])
    expect(calls[0]?.init?.credentials).toBe('same-origin')
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal)
  })
  it('an answer that isn’t JSON (a platform page, the app shell) or carries no list is a problem to say, never a list', async () => {
    await expect(stravaActivities(0, answer(200, '<!doctype html>', 'text/html').fetcher)).rejects.toThrow('the import answered 200')
    await expect(stravaActivities(0, answer(504, '<html>Gateway Timeout</html>', 'text/html').fetcher)).rejects.toThrow('the import answered 504')
    expect(await stravaActivities(0, answer(200, { hello: 1 }).fetcher)).toEqual({ kind: 'ok', activities: undefined })
  })
  it('reads a 401 that says connected false as the connection being gone, with the function’s sentence', async () => {
    expect(await stravaActivities(0, answer(401, { error: 'Strava no longer accepts this connection; connect again.', connected: false }).fetcher)).toEqual({
      kind: 'disconnected',
      words: 'Strava no longer accepts this connection; connect again.',
    })
    expect(await stravaActivities(0, answer(401, { connected: false }).fetcher)).toEqual({ kind: 'disconnected', words: 'Strava is no longer connected; connect again.' })
  })
  it('any other refusal is a problem to say, not a disconnect: an account needed, a rate limit, Strava down', async () => {
    await expect(stravaActivities(0, answer(401, { error: 'Sign in on this phone first: Settings, Account.', account: 'required' }).fetcher)).rejects.toThrow('Sign in on this phone first')
    await expect(stravaActivities(0, answer(429, { error: 'Strava’s rate limit is reached; try again in 15 minutes.' }).fetcher)).rejects.toThrow('rate limit')
    await expect(stravaActivities(0, answer(502, { error: 'Strava answered 500.' }).fetcher)).rejects.toThrow('Strava answered 500.')
  })
})

describe('stravaDisconnect', () => {
  it('says whether Strava confirmed the revoke', async () => {
    expect(await stravaDisconnect(answer(200, { connected: false, revoked: true }).fetcher)).toBe(true)
    expect(await stravaDisconnect(answer(200, { connected: false, revoked: false }).fetcher)).toBe(false)
    await expect(stravaDisconnect(answer(401, { error: 'Sign in on this phone first: Settings, Account.' }).fetcher)).rejects.toThrow('Sign in on this phone first')
  })
})
