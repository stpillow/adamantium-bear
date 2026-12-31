import { describe, expect, it } from 'vitest'
import { REQUEST_TOTAL_MS, TokenFailure, UPSTREAM_CALL_MS, UPSTREAM_TOTAL_MS, authorizeUrl, configured, cookie, dailyLimitReached, fresh, handle, readCookie, scopeGranted, seal, trim, unseal, type Env, type Tokens } from './strava.ts'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { mintAccount, revokeAccount, type Db } from './_accounts.ts'
import { sealSession } from './_session.ts'
import { checkSymbol, hashCode } from './_code.ts'
import { handle as authHandle } from './auth.ts'
import type { FunctionEnv } from './strava.ts'
import { testDb, type TestDb } from './_testDb.ts'

const ENV: Required<Env> = { STRAVA_CLIENT_ID: '123', STRAVA_CLIENT_SECRET: 'shh', STRAVA_COOKIE_KEY: 'k'.repeat(40) }
const NOW = 1_800_000_000
const tokens = (over: Partial<Tokens> = {}): Tokens => ({ access_token: 'a1', refresh_token: 'r1', expires_at: NOW + 3600, ...over })
const req = (path: string, init: RequestInit & { cookies?: string } = {}) =>
  new Request(`https://knee-rebuild.vercel.app${path}`, { ...init, headers: init.cookies ? { cookie: init.cookies } : {} })

/** What the functions logged in a test: every console.error line, as its arguments. The line itself is kept off the test output. */
let logged: unknown[][] = []
beforeEach(() => {
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    logged.push(args)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
})

/** A stand-in for Strava: records each call, answers from the routes given. */
function fakeStrava(routes: Record<string, () => Response>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    const route = Object.keys(routes).find((r) => url.startsWith(r))
    return route ? routes[route]!() : new Response('no route', { status: 500 })
  }) as typeof fetch
  return { fetcher, calls }
}
const tokenResponse = (t: Tokens) => () => new Response(JSON.stringify({ ...t, athlete: { id: 9 } }), { status: 200 })

describe('configuration', () => {
  it('needs the client id, the secret and a cookie key of 32 or more characters', () => {
    expect(configured(ENV)).toBe(true)
    expect(configured({ ...ENV, STRAVA_COOKIE_KEY: 'short' })).toBe(false)
    expect(configured({ STRAVA_CLIENT_ID: '1' })).toBe(false)
  })
  it('says so on status, and refuses everything else', async () => {
    expect(await (await handle(req('/api/strava?action=status'), {})).json()).toEqual({ configured: false, connected: false })
    expect((await handle(req('/api/strava?action=activities&after=0'), {})).status).toBe(503)
  })
})

describe('the sealed cookie', () => {
  it('round-trips, and reads as nothing when tampered with or sealed under another key', async () => {
    // Long, distinctive plaintext: a two-character token like 'r1' can turn up in the sealed text by chance.
    const plain = tokens({ access_token: 'access-token-plaintext-marker', refresh_token: 'refresh-token-plaintext-marker' })
    const sealed = await seal(plain, ENV.STRAVA_COOKIE_KEY)
    expect(sealed).not.toContain('access-token-plaintext-marker')
    expect(sealed).not.toContain('refresh-token-plaintext-marker')
    expect(await unseal(sealed, ENV.STRAVA_COOKIE_KEY)).toEqual(plain)
    expect(await unseal(sealed, 'x'.repeat(40))).toBeNull()
    // Change one character in the middle: always a real change (the last characters can carry unused bits, or already be 'AA').
    const at = Math.floor(sealed.length / 2)
    const tampered = `${sealed.slice(0, at)}${sealed[at] === 'A' ? 'B' : 'A'}${sealed.slice(at + 1)}`
    expect(tampered).not.toBe(sealed)
    expect(await unseal(tampered, ENV.STRAVA_COOKIE_KEY)).toBeNull()
    expect(await unseal('garbage', ENV.STRAVA_COOKIE_KEY)).toBeNull()
    expect(await unseal(undefined, ENV.STRAVA_COOKIE_KEY)).toBeNull()
  })
  it('is HttpOnly, Secure, SameSite=Lax and scoped to /api', () => {
    expect(cookie('kr_strava', 'v', 60)).toBe('kr_strava=v; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=60')
    expect(readCookie('a=1; kr_strava=x.y=; b=2', 'kr_strava')).toBe('x.y=')
    expect(readCookie(null, 'kr_strava')).toBeUndefined()
  })
})

describe('Strava pieces', () => {
  it('asks for read access to all his activities', () => {
    const u = new URL(authorizeUrl('123', 'https://x/api/strava?action=callback', 'st'))
    expect(u.origin + u.pathname).toBe('https://www.strava.com/oauth/authorize')
    expect(Object.fromEntries(u.searchParams)).toEqual({ client_id: '123', redirect_uri: 'https://x/api/strava?action=callback', response_type: 'code', approval_prompt: 'auto', scope: 'activity:read_all', state: 'st' })
  })
  it('accepts either activity scope, and nothing without one', () => {
    expect(scopeGranted('read,activity:read_all')).toBe(true)
    expect(scopeGranted('read,activity:read')).toBe(true)
    expect(scopeGranted('read')).toBe(false)
    expect(scopeGranted(null)).toBe(false)
  })
  it('passes on only what the import reads: the summary heart-rate averages now survive; maps, athletes and streams still don’t (metrics phase 2)', () => {
    expect(trim({ id: 1, name: 'R', sport_type: 'Run', distance: 1, moving_time: 2, start_date_local: 's', map: { polyline: 'xyz' }, average_heartrate: 150.4, max_heartrate: 171, athlete: { id: 9 } })).toEqual({
      id: 1,
      name: 'R',
      sport_type: 'Run',
      distance: 1,
      moving_time: 2,
      start_date_local: 's',
      average_heartrate: 150.4,
      max_heartrate: 171,
    })
  })
  it('keeps a field only when it is text, a finite number or null: an object, a list or a flag where a value belongs is left out', () => {
    expect(trim({ id: { evil: 1 }, name: ['x'], sport_type: true, distance: '5000', moving_time: Number.NaN, start_date_local: 42, perceived_exertion: null, max_heartrate: Number.POSITIVE_INFINITY })).toEqual({
      distance: '5000',
      start_date_local: 42,
      perceived_exertion: null,
    })
  })
  it('refreshes a token that expires within a minute, keeping the rotated refresh token', async () => {
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(tokens({ access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 21600 })) })
    expect(await fresh(ENV, tokens(), NOW, fetcher)).toEqual({ tokens: tokens(), refreshed: false })
    const out = await fresh(ENV, tokens({ expires_at: NOW + 30 }), NOW, fetcher)
    expect(out).toEqual({ tokens: { access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 21600 }, refreshed: true })
    expect(String(calls[0]?.init?.body)).toContain('grant_type=refresh_token')
    expect(String(calls[0]?.init?.body)).toContain('client_secret=shh')
  })
})

describe('the flow', () => {
  it('connect sends him to Strava with a state it also sets as a short cookie', async () => {
    const res = await handle(req('/api/strava?action=connect'), ENV)
    expect(res.status).toBe(302)
    const location = new URL(res.headers.get('location') ?? '')
    expect(location.searchParams.get('redirect_uri')).toBe('https://knee-rebuild.vercel.app/api/strava?action=callback')
    expect(res.headers.get('set-cookie')).toContain(`kr_strava_state=${location.searchParams.get('state')}`)
  })

  it('callback refuses a state it didn’t send, a denial, and a missing scope, without calling Strava', async () => {
    const { fetcher, calls } = fakeStrava({})
    const back = async (q: string, c = 'kr_strava_state=s1') => (await handle(req(`/api/strava?action=callback&${q}`, { cookies: c }), ENV, () => NOW, fetcher)).headers.get('location')
    expect(await back('state=s2&code=c&scope=activity:read_all')).toBe('/#/strava?result=state')
    expect(await back('state=s1&code=c&scope=activity:read_all', '')).toBe('/#/strava?result=state')
    expect(await back('state=s1&error=access_denied')).toBe('/#/strava?result=denied')
    expect(await back('state=s1&code=c&scope=read')).toBe('/#/strava?result=scope')
    expect(calls).toHaveLength(0)
  })

  it('callback trades the code for tokens and keeps them sealed in the cookie', async () => {
    const plain = tokens({ access_token: 'access-token-plaintext-marker', refresh_token: 'refresh-token-plaintext-marker' })
    const { fetcher } = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(plain) })
    const res = await handle(req('/api/strava?action=callback&state=s1&code=c&scope=read,activity:read_all', { cookies: 'kr_strava_state=s1' }), ENV, () => NOW, fetcher)
    expect(res.headers.get('location')).toBe('/#/strava?result=connected')
    const set = res.headers.getSetCookie().find((c) => c.startsWith('kr_strava='))
    expect(set).toBeDefined()
    expect(set).not.toContain('access-token-plaintext-marker')
    expect(set).not.toContain('refresh-token-plaintext-marker')
    const value = set!.split(';')[0]!.slice('kr_strava='.length)
    expect(await unseal(value, ENV.STRAVA_COOKIE_KEY)).toEqual(plain)
  })

  it('activities needs the cookie, a whole-number after, and returns trimmed pages', async () => {
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const page = Array.from({ length: 3 }, (_, i) => ({ id: i, sport_type: 'Run', distance: 1, moving_time: 1, start_date_local: 's', map: {} }))
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response(JSON.stringify(page)) })
    expect((await handle(req('/api/strava?action=activities&after=0'), ENV, () => NOW, fetcher)).status).toBe(401)
    expect((await handle(req('/api/strava?action=activities&after=x', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, fetcher)).status).toBe(400)
    const res = await handle(req('/api/strava?action=activities&after=100', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, fetcher)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { activities: unknown[] }).activities).toEqual(page.map(({ map: _m, ...a }) => a))
    expect(calls.at(-1)?.url).toBe('https://www.strava.com/api/v3/athlete/activities?after=100&per_page=100&page=1')
    const sent = calls.at(-1)?.init?.headers as Record<string, string> | undefined
    expect(sent?.Authorization).toBe('Bearer a1')
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('after must be plain epoch seconds: missing, empty, hex, exponent, signed and overlong forms are refused before Strava is asked', async () => {
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response('[]') })
    const ask = (query: string) => handle(req(`/api/strava?action=activities${query}`, { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, fetcher)
    for (const bad of ['', '&after=', '&after=%20', '&after=0x10', '&after=1e21', '&after=9007199254740993', '&after=-1', '&after=+5', '&after=1.5', '&after=12%2034', '&after=1&after=2x']) {
      const res = await ask(bad)
      expect(res.status, bad).toBe(400)
      expect(await res.json(), bad).toEqual({ error: 'after must be epoch seconds.' })
    }
    expect(calls).toHaveLength(0)
    expect((await ask('&after=0')).status).toBe(200)
    expect((await ask('&after=1799000000')).status).toBe(200)
    expect(calls.map((c) => new URL(c.url).searchParams.get('after'))).toEqual(['0', '1799000000'])
  })

  it('each action takes its own method only, and a refusal names it in Allow (RFC 9110 15.5.6), before anything else is read', async () => {
    const { fetcher, calls } = fakeStrava({})
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const refused = async (action: string, method: string) => {
      const res = await handle(req(`/api/strava?action=${action}&after=0`, { method, cookies: `kr_strava=${sealed}; kr_strava_state=s1` }), ENV, () => NOW, fetcher)
      return [res.status, res.headers.get('allow'), res.headers.getSetCookie().length]
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      for (const action of ['status', 'connect', 'callback', 'activities']) expect(await refused(action, method), `${method} ${action}`).toEqual([405, action === 'status' ? 'GET, HEAD' : 'GET', 0])
    }
    for (const action of ['connect', 'callback', 'activities']) expect(await refused(action, 'HEAD'), `HEAD ${action}`).toEqual([405, 'GET', 0])
    for (const method of ['GET', 'HEAD', 'PUT', 'DELETE']) expect(await refused('disconnect', method), `${method} disconnect`).toEqual([405, 'POST', 0])
    expect(calls).toHaveLength(0)
    // The methods in use still answer; status also answers a HEAD (an uptime check).
    expect((await handle(req('/api/strava?action=status', { method: 'HEAD' }), ENV)).status).toBe(200)
    expect((await handle(req('/api/strava?action=status'), ENV)).status).toBe(200)
    // An action the function doesn't have is still a 404, whatever the method.
    expect((await handle(req('/api/strava?action=nope', { method: 'DELETE' }), ENV)).status).toBe(404)
  })

  it('activities leaves out anything in Strava’s list that isn’t an object, and answers 502 for a body that isn’t a list', async () => {
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const page = (body: unknown) => fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response(JSON.stringify(body)) }).fetcher
    const mixed = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, page([1, 'x', null, ['y'], { id: 7, name: 'Run', athlete: { id: 9 } }]))
    expect(mixed.status).toBe(200)
    expect(await mixed.json()).toEqual({ activities: [{ id: 7, name: 'Run' }] })
    const notList = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, page({ message: 'hello' }))
    expect(notList.status).toBe(502)
    expect(await notList.json()).toEqual({ error: 'Strava sent an unreadable list.' })
  })

  it('activities says so when Strava rate-limits, and asks to connect again when a refresh fails', async () => {
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const limited = fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response('', { status: 429 }) })
    expect((await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, limited.fetcher)).status).toBe(429)
    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const refused = fakeStrava({ 'https://www.strava.com/oauth/token': () => new Response('', { status: 400 }) })
    const res = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${expired}` }), ENV, () => NOW, refused.fetcher)
    expect(res.status).toBe(401)
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  it('every call to Strava carries a time limit and follows no redirect (the token call would replay the client secret to wherever it pointed)', async () => {
    const renewed = tokens({ access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 21600 })
    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const strava = fakeStrava({
      'https://www.strava.com/oauth/token': tokenResponse(renewed),
      'https://www.strava.com/api/v3/athlete/activities': () => new Response('[]'),
      'https://www.strava.com/oauth/deauthorize': () => new Response('{}'),
    })
    await handle(req('/api/strava?action=callback&state=s1&code=c&scope=activity:read_all', { cookies: 'kr_strava_state=s1' }), ENV, () => NOW, strava.fetcher)
    await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${expired}` }), ENV, () => NOW, strava.fetcher)
    await handle(req('/api/strava?action=disconnect', { method: 'POST', cookies: `kr_strava=${expired}` }), ENV, () => NOW, strava.fetcher)
    expect(strava.calls.map((c) => new URL(c.url).pathname)).toEqual(['/oauth/token', '/oauth/token', '/api/v3/athlete/activities', '/oauth/token', '/oauth/deauthorize'])
    for (const c of strava.calls) {
      expect(c.init?.signal, c.url).toBeInstanceOf(AbortSignal)
      expect(c.init?.redirect, c.url).toBe('error')
    }
    // One request's calls together stay under the function's own limit, with room for the account check.
    expect(UPSTREAM_CALL_MS).toBeLessThanOrEqual(8000)
    expect(UPSTREAM_TOTAL_MS).toBeLessThanOrEqual(20_000)
  })

  it('a Strava that takes too long is a 504 in words; the connection, and a token renewed on the way, are kept', async () => {
    const timeout = () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const slowPage = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, timeout as typeof fetch)
    expect(slowPage.status).toBe(504)
    expect(await slowPage.json()).toEqual({ error: 'Strava took too long to answer; try again.' })
    expect(slowPage.headers.getSetCookie()).toEqual([])

    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const slowRenewal = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${expired}` }), ENV, () => NOW, timeout as typeof fetch)
    expect(slowRenewal.status).toBe(504)
    expect(await slowRenewal.json()).toEqual({ error: 'Strava took too long to answer; try again.' })
    expect(slowRenewal.headers.getSetCookie()).toEqual([])

    const renewed = tokens({ access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 21600 })
    const renewsThenStalls = (async (input: string | URL | Request) => (String(input).endsWith('/oauth/token') ? tokenResponse(renewed)() : timeout())) as typeof fetch
    const res = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${expired}` }), ENV, () => NOW, renewsThenStalls)
    expect(res.status).toBe(504)
    const set = res.headers.getSetCookie().find((c) => c.startsWith('kr_strava='))
    expect(await unseal(set?.split(';')[0]?.slice('kr_strava='.length), ENV.STRAVA_COOKIE_KEY)).toEqual(renewed)

    // Disconnect clears the cookie either way and says Strava did not confirm.
    const off = await handle(req('/api/strava?action=disconnect', { method: 'POST', cookies: `kr_strava=${sealed}` }), ENV, () => NOW, timeout as typeof fetch)
    expect(await off.json()).toEqual({ connected: false, revoked: false })
  })

  it('the time limit really ends a call that never answers', async () => {
    // What fetch does: pending until its signal aborts, then rejecting with the signal's reason.
    const hangs = ((_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error)))) as typeof fetch
    const failure = await fresh(ENV, tokens({ expires_at: NOW - 10 }), NOW, hangs, { signal: AbortSignal.timeout(20), redirect: 'error' }).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(TokenFailure)
    expect((failure as TokenFailure).kind).toBe('slow')
  })

  it('a token Strava no longer accepts (revoked elsewhere) ends the connection: 401, the cookie cleared, and connected false for the screen', async () => {
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const gone = fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response('{"message":"Authorization Error"}', { status: 401 }) })
    const res = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, gone.fetcher)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Strava no longer accepts this connection; connect again.', connected: false })
    expect(res.headers.getSetCookie()).toEqual(['kr_strava=; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=0'])
    // The other two ways of not being connected say so the same way.
    const none = await handle(req('/api/strava?action=activities&after=0'), ENV, () => NOW, gone.fetcher)
    expect(await none.json()).toEqual({ error: 'Not connected to Strava.', connected: false })
    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const refused = fakeStrava({ 'https://www.strava.com/oauth/token': () => new Response('', { status: 400 }) })
    const res2 = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${expired}` }), ENV, () => NOW, refused.fetcher)
    expect(await res2.json()).toEqual({ error: 'Strava would not renew access; connect again.', connected: false })
    // Any other refusal from Strava is not about the connection, and keeps it.
    const forbidden = fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response('', { status: 403 }) })
    const res3 = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, forbidden.fetcher)
    expect(res3.status).toBe(502)
    expect(res3.headers.getSetCookie()).toEqual([])
  })

  it('a rate limit names the window that is used up: 15 minutes, or the day', async () => {
    const h = (o: Record<string, string>) => new Headers(o)
    expect(dailyLimitReached(h({}))).toBe(false)
    expect(dailyLimitReached(h({ 'X-RateLimit-Limit': '200,2000', 'X-RateLimit-Usage': '200,1999' }))).toBe(false)
    expect(dailyLimitReached(h({ 'X-RateLimit-Limit': '200,2000', 'X-RateLimit-Usage': '12,2000' }))).toBe(true)
    expect(dailyLimitReached(h({ 'X-ReadRateLimit-Limit': '100,1000', 'X-ReadRateLimit-Usage': '3,1001' }))).toBe(true)
    expect(dailyLimitReached(h({ 'X-RateLimit-Limit': 'junk', 'X-RateLimit-Usage': ',' }))).toBe(false)
    expect(dailyLimitReached(h({ 'X-RateLimit-Limit': '0,0', 'X-RateLimit-Usage': '0,0' }))).toBe(false)
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const words = async (headers: Record<string, string>) => {
      const limited = fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response('', { status: 429, headers }) })
      const res = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, limited.fetcher)
      expect(res.status).toBe(429)
      return ((await res.json()) as { error: string }).error
    }
    expect(await words({})).toBe('Strava’s rate limit is reached; try again in 15 minutes.')
    expect(await words({ 'X-ReadRateLimit-Limit': '100,1000', 'X-ReadRateLimit-Usage': '100,400' })).toBe('Strava’s rate limit is reached; try again in 15 minutes.')
    expect(await words({ 'X-ReadRateLimit-Limit': '100,1000', 'X-ReadRateLimit-Usage': '40,1000' })).toBe('Strava’s daily limit is reached; try again tomorrow.')
  })

  it('a renewal that fails for any reason but Strava refusing the grant keeps the cookie, so the next tap tries again with the same refresh token', async () => {
    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const renewal = (fetcher: typeof fetch) => handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${expired}` }), ENV, () => NOW, fetcher)
    const token = 'https://www.strava.com/oauth/token'
    const down = await renewal(fakeStrava({ [token]: () => new Response('upstream unavailable', { status: 503 }) }).fetcher)
    const limited = await renewal(fakeStrava({ [token]: () => new Response('', { status: 429 }) }).fetcher)
    const offline = await renewal((() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch)
    const garbled = await renewal(fakeStrava({ [token]: () => new Response('<html>', { status: 200 }) }).fetcher)
    const partial = await renewal(fakeStrava({ [token]: () => new Response(JSON.stringify({ access_token: 'a2' }), { status: 200 }) }).fetcher)
    for (const [label, res, status] of [['503', down, 502], ['429', limited, 429], ['network', offline, 502], ['not JSON', garbled, 502], ['half a token', partial, 502]] as const) {
      expect(res.status, label).toBe(status)
      expect(res.headers.getSetCookie(), label).toEqual([])
      const text = await res.text()
      expect(text, label).not.toMatch(/connect again/)
      expect(text, label).not.toMatch(/fetch failed|upstream unavailable|html/)
    }
    // Strava refusing the grant itself (RFC 6749 5.2: 400 invalid_grant, 401 invalid_client) is the one case that ends the connection.
    for (const status of [400, 401]) {
      const res = await renewal(fakeStrava({ [token]: () => new Response('{"message":"Bad Request"}', { status }) }).fetcher)
      expect(res.status, String(status)).toBe(401)
      expect(res.headers.getSetCookie(), String(status)).toEqual(['kr_strava=; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=0'])
      expect(await res.json()).toEqual({ error: 'Strava would not renew access; connect again.', connected: false })
    }
  })

  it('keeps a renewed token in the cookie even when the page that follows fails (Strava rotates the refresh token)', async () => {
    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const renewed = tokens({ access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 21600 })
    const keeps = async (fetcher: typeof fetch, status: number) => {
      const res = await handle(req('/api/strava?action=activities&after=0', { cookies: `kr_strava=${expired}` }), ENV, () => NOW, fetcher)
      expect(res.status).toBe(status)
      const set = res.headers.getSetCookie().find((c) => c.startsWith('kr_strava='))
      expect(set, `status ${status}`).toBeDefined()
      expect(await unseal(set!.split(';')[0]!.slice('kr_strava='.length), ENV.STRAVA_COOKIE_KEY)).toEqual(renewed)
    }
    const page = 'https://www.strava.com/api/v3/athlete/activities'
    await keeps(fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(renewed), [page]: () => new Response('', { status: 429 }) }).fetcher, 429)
    await keeps(fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(renewed), [page]: () => new Response('', { status: 503 }) }).fetcher, 502)
    await keeps(fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(renewed), [page]: () => new Response('not json', { status: 200 }) }).fetcher, 502)
  })

  it('disconnect renews an expired token before revoking, and says when Strava did not take the revoke', async () => {
    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const renewed = tokens({ access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 21600 })
    const ok = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(renewed), 'https://www.strava.com/oauth/deauthorize': () => new Response('{}') })
    const res = await handle(req('/api/strava?action=disconnect', { method: 'POST', cookies: `kr_strava=${expired}` }), ENV, () => NOW, ok.fetcher)
    expect(await res.json()).toEqual({ connected: false, revoked: true })
    const revoke = ok.calls.find((c) => c.url.endsWith('/oauth/deauthorize'))
    expect((revoke?.init?.headers as Record<string, string> | undefined)?.Authorization).toBe('Bearer a2')
    const refused = fakeStrava({ 'https://www.strava.com/oauth/deauthorize': () => new Response('', { status: 401 }) })
    const fresh = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const res2 = await handle(req('/api/strava?action=disconnect', { method: 'POST', cookies: `kr_strava=${fresh}` }), ENV, () => NOW, refused.fetcher)
    expect(await res2.json()).toEqual({ connected: false, revoked: false })
    expect(res2.headers.get('set-cookie')).toContain('kr_strava=; ')
  })

  it('accounts off: a disconnect another site sends is refused, with no cookie cleared and Strava not told; the app’s own still works', async () => {
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/oauth/deauthorize': () => new Response('{}') })
    const post = (headers: Record<string, string>, withCookie = true) =>
      handle(new Request('https://knee-rebuild.vercel.app/api/strava?action=disconnect', { method: 'POST', headers: { ...headers, ...(withCookie ? { cookie: `kr_strava=${sealed}` } : {}) } }), ENV, () => NOW, fetcher)
    // A cross-site form POST is a top-level navigation: the Lax cookie isn't sent, but the answer's Set-Cookie would still clear it.
    for (const [label, res] of [
      ['a form on another site', await post({ origin: 'https://evil.example', 'sec-fetch-site': 'cross-site', 'content-type': 'application/x-www-form-urlencoded' }, false)],
      ['another site, with the cookie', await post({ origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' })],
      ['a sibling site', await post({ 'sec-fetch-site': 'same-site' })],
      ['another origin, from a browser without fetch metadata', await post({ origin: 'https://evil.example' })],
    ] as const) {
      expect(res.status, label).toBe(403)
      expect(await res.json(), label).toEqual({ error: 'This only works from inside the app.' })
      expect(res.headers.getSetCookie(), label).toEqual([])
    }
    expect(calls).toHaveLength(0)
    const owns: Record<string, string>[] = [{ origin: 'https://knee-rebuild.vercel.app', 'sec-fetch-site': 'same-origin' }, { 'sec-fetch-site': 'same-origin' }, { origin: 'https://knee-rebuild.vercel.app' }]
    for (const own of owns) {
      const res = await post(own)
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ connected: false, revoked: true })
    }
  })

  it('disconnect takes POST only, tells Strava, and clears the cookie', async () => {
    const sealed = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/oauth/deauthorize': () => new Response('{}') })
    expect((await handle(req('/api/strava?action=disconnect', { cookies: `kr_strava=${sealed}` }), ENV, () => NOW, fetcher)).status).toBe(405)
    const res = await handle(req('/api/strava?action=disconnect', { method: 'POST', cookies: `kr_strava=${sealed}` }), ENV, () => NOW, fetcher)
    expect(await res.json()).toEqual({ connected: false, revoked: true })
    expect(res.headers.get('set-cookie')).toContain('kr_strava=; ')
    expect(calls).toHaveLength(1)
  })
})

describe('with accounts (M-U2)', () => {
  const ACC: FunctionEnv = { ...ENV, DATABASE_URL: 'postgres://unused', AUTH_COOKIE_KEY: 'c'.repeat(40), AUTH_CODE_PEPPER: 'p'.repeat(40) }
  const ORIGIN = 'https://knee-rebuild.vercel.app'
  let db: TestDb
  const getDb = () => Promise.resolve<Db>(db)
  const noDb = () => Promise.reject(new Error('the database was asked for'))
  beforeAll(async () => {
    db = await testDb()
  })
  afterAll(async () => {
    await db.close()
  })
  beforeEach(async () => {
    await db.reset()
    await mintAccount(db, { id: 't1', name: 'Alex', role: 'tester', hash: 'a'.repeat(64), at: NOW - 100 })
  })
  /** req() replaces the headers; this one takes them. */
  const reqH = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) => new Request(`${ORIGIN}${path}`, init)
  const signedIn = async (sub = 't1', env: FunctionEnv = ACC) => `kr_session=${await sealSession(sub, env, NOW)}`
  const run = (r: Request, env: FunctionEnv = ACC, fetcher: typeof fetch = fakeStrava({}).fetcher, d: () => Promise<Db> = getDb) => handle(r, env, () => NOW, fetcher, d)

  it('a wrong method is refused before the account check wakes the database', async () => {
    for (const [action, method, allow] of [['status', 'POST', 'GET, HEAD'], ['activities', 'DELETE', 'GET'], ['connect', 'POST', 'GET'], ['callback', 'POST', 'GET'], ['disconnect', 'GET', 'POST']] as const) {
      const res = await run(reqH(`/api/strava?action=${action}`, { method, headers: { cookie: await signedIn() } }), ACC, fakeStrava({}).fetcher, noDb)
      expect([res.status, res.headers.get('allow')], `${method} ${action}`).toEqual([405, allow])
    }
  })

  it('signed out: status, activities and disconnect need an account, and connect goes back to say so', async () => {
    for (const path of ['/api/strava?action=status', '/api/strava?action=activities&after=0']) {
      const res = await run(reqH(path), ACC, fakeStrava({}).fetcher, noDb)
      expect(res.status, path).toBe(401)
      expect(await res.json(), path).toEqual({ error: 'Sign in on this phone first: Settings, Account.', account: 'required' })
    }
    expect((await run(reqH('/api/strava?action=disconnect', { method: 'POST', headers: { origin: ORIGIN } }))).status).toBe(401)
    const connect = await run(reqH('/api/strava?action=connect'))
    expect(connect.status).toBe(302)
    expect(connect.headers.get('location')).toBe('/#/strava?result=account')
  })

  it('a bad session cookie on connect is cleared on the way back', async () => {
    const res = await run(reqH('/api/strava?action=connect', { headers: { cookie: 'kr_session=junk' } }))
    expect(res.headers.get('location')).toBe('/#/strava?result=account')
    expect(res.headers.getSetCookie()).toEqual(['kr_session=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0'])
  })

  it('signed in: status answers as before', async () => {
    const res = await run(reqH('/api/strava?action=status', { headers: { cookie: await signedIn() } }))
    expect(await res.json()).toEqual({ configured: true, connected: false })
  })

  it('a revoked account, or one from before a generation bump, is refused', async () => {
    const c = await signedIn()
    await revokeAccount(db, 't1', NOW)
    const revoked = await run(reqH('/api/strava?action=status', { headers: { cookie: c } }))
    expect(revoked.status).toBe(401)
    // A readable session is left for redeem to see who held this context (the Strava hand-over rule).
    expect(revoked.headers.getSetCookie()).toEqual([])
    const stale = await run(reqH('/api/strava?action=status', { headers: { cookie: await signedIn() } }), { ...ACC, AUTH_KEY_GENERATION: '2' }, fakeStrava({}).fetcher, noDb)
    expect(stale.status).toBe(401)
  })

  it('half set (no pepper): every action fails closed with a 503, the callback included', async () => {
    const broken = { ...ACC, AUTH_CODE_PEPPER: '' }
    const res = await run(reqH('/api/strava?action=status', { headers: { cookie: await signedIn() } }), broken, fakeStrava({}).fetcher, noDb)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'Accounts are half set up on this deployment.', account: 'setup' })
    expect((await run(reqH('/api/strava?action=connect'), broken, fakeStrava({}).fetcher, noDb)).headers.get('location')).toBe('/#/strava?result=account-setup')
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(tokens()) })
    const cb = await run(reqH('/api/strava?action=callback&state=s1&code=c&scope=activity:read_all', { headers: { cookie: 'kr_strava_state=s1' } }), broken, fetcher, noDb)
    expect(cb.headers.get('location')).toBe('/#/strava?result=account-setup')
    expect(calls).toHaveLength(0)
  })

  it('a database that fails: a 503 for calls, and connect goes back saying so', async () => {
    const failing = () => Promise.reject(new Error('postgres://u:pw@ep-hidden.neon.tech down'))
    const res = await run(reqH('/api/strava?action=status', { headers: { cookie: await signedIn() } }), ACC, fakeStrava({}).fetcher, failing)
    expect(res.status).toBe(503)
    expect(await res.text()).not.toMatch(/neon|postgres/)
    const connect = await run(reqH('/api/strava?action=connect', { headers: { cookie: await signedIn() } }), ACC, fakeStrava({}).fetcher, failing)
    expect(connect.headers.get('location')).toBe('/#/strava?result=unavailable')
    // Each is logged as one fixed line; nothing of the error.
    expect(logged).toEqual([['kr', 'session', 'Error'], ['kr', 'session', 'Error']])
    expect(JSON.stringify(logged)).not.toMatch(/neon|postgres|hidden|pw/)
  })

  it('one time budget for the whole request, the account check included: a renewal the phone could not hear the end of is never started', async () => {
    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const renewed = tokens({ access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 21600 })
    const c = await signedIn()
    const ask = (strava: ReturnType<typeof fakeStrava>, gateMs: number) => {
      // The account check's database statements take `gateMs` of the request's time before Strava is reached.
      let ms = 0
      const slowDb = () => {
        ms += gateMs
        return Promise.resolve<Db>(db)
      }
      return handle(reqH('/api/strava?action=activities&after=0', { headers: { cookie: `${c}; kr_strava=${expired}` } }), ACC, () => NOW, strava.fetcher, slowDb, () => ms)
    }
    // 15 of the 22 seconds gone: under one call's time is left, so the renewal, which would rotate the refresh token, is not started.
    const late = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(renewed) })
    const res = await ask(late, 15_000)
    expect(res.status).toBe(504)
    expect(await res.json()).toEqual({ error: 'Strava took too long to answer; try again.' })
    expect(late.calls).toEqual([])
    // The cookie it leaves (bound to the account on the way) still holds the refresh token Strava knows.
    const left = res.headers.getSetCookie().find((set) => set.startsWith('kr_strava='))
    expect(await unseal(left?.split(';')[0]?.slice('kr_strava='.length), ENV.STRAVA_COOKIE_KEY)).toEqual({ k: 'strava', sub: 't1', tokens: tokens({ expires_at: NOW - 10 }) })
    // With time in hand the same request renews and reads as ever.
    const inTime = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(renewed), 'https://www.strava.com/api/v3/athlete/activities': () => Response.json([]) })
    const ok = await ask(inTime, 1_000)
    expect(ok.status).toBe(200)
    expect(inTime.calls.map((call) => new URL(call.url).pathname)).toEqual(['/oauth/token', '/api/v3/athlete/activities'])
    // The whole request ends before the phone stops listening (25 s, src/app/strava.ts) with room for the answer to travel.
    expect(REQUEST_TOTAL_MS).toBeLessThanOrEqual(22_000)
    expect(REQUEST_TOTAL_MS).toBeGreaterThan(UPSTREAM_TOTAL_MS)
  })

  /** A fetcher that treats its signal as fetch does: it answers after `ms` (never, for null), or rejects with the signal's reason once that aborts. */
  const slowStrava = (ms: number | null, respond: () => Response) => {
    const calls: string[] = []
    const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
      calls.push(new URL(String(input)).pathname)
      const signal = init?.signal ?? undefined
      return new Promise<Response>((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason)
        const timer = ms === null ? undefined : setTimeout(() => resolve(respond()), ms)
        signal?.addEventListener('abort', () => {
          clearTimeout(timer)
          reject(signal.reason)
        })
      })
    }) as typeof fetch
    return { fetcher, calls }
  }
  /** A request whose account check takes `gateMs` of the clock before anything else happens. */
  const after = (gateMs: number, r: Request, fetcher: typeof fetch) => {
    let ms = 0
    const slowDb = () => {
      ms += gateMs
      return Promise.resolve<Db>(db)
    }
    return handle(r, ACC, () => NOW, fetcher, slowDb, () => ms)
  }

  it('Strava gets what the request has left, not a fresh total: no call outlives the budget', async () => {
    const good = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const read = async (gateMs: number, strava: ReturnType<typeof slowStrava>) => after(gateMs, reqH('/api/strava?action=activities&after=0', { headers: { cookie: `${await signedIn()}; kr_strava=${good}` } }), strava.fetcher)
    // The budget is spent: a page Strava would answer in 50 ms is not waited for.
    const spent = await read(22_500, slowStrava(50, () => Response.json([])))
    expect(spent.status).toBe(504)
    expect(await spent.json()).toEqual({ error: 'Strava took too long to answer; try again.' })
    // A tenth of a second left and a page that never answers: the request ends then, not after the 8 s a call may take.
    const began = Date.now()
    const hung = await read(21_900, slowStrava(null, () => Response.json([])))
    expect(hung.status).toBe(504)
    expect(Date.now() - began).toBeLessThan(2_000)
  })

  it('the callback’s exchange keeps its own time limit: no phone is timing it, and the code is good once', async () => {
    const res = await run(reqH('/api/strava?action=connect', { headers: { cookie: await signedIn() } }))
    const state = new URL(res.headers.get('location') ?? '').searchParams.get('state') ?? ''
    const sealed = (res.headers.getSetCookie().find((c) => c.startsWith('kr_strava_state=')) ?? '').split(';')[0] ?? ''
    // The account read ran long (a cold, slow database): past the 22 s an activities request is given.
    const strava = slowStrava(50, tokenResponse(tokens()))
    const cb = await after(22_500, reqH(`/api/strava?action=callback&state=${state}&code=c&scope=activity:read_all`, { headers: { cookie: sealed } }), strava.fetcher)
    expect(cb.headers.get('location')).toBe('/#/strava?result=connected')
    expect(strava.calls).toEqual(['/oauth/token'])
    expect(cb.headers.getSetCookie().some((c) => c.startsWith('kr_strava=') && !c.startsWith('kr_strava=;'))).toBe(true)
  })

  it('what Strava does wrong is an answer, not an unexpected error: an outage, a refusal, a timeout and a junk list log nothing', async () => {
    const expired = await seal(tokens({ expires_at: NOW - 10 }), ENV.STRAVA_COOKIE_KEY)
    const sealedTokens = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const c = await signedIn()
    const ask = (strava: string, fetcher: typeof fetch) => run(reqH('/api/strava?action=activities&after=0', { headers: { cookie: `${c}; kr_strava=${strava}` } }), ACC, fetcher)
    await ask(expired, fakeStrava({ 'https://www.strava.com/oauth/token': () => new Response('secret-upstream-body', { status: 503 }) }).fetcher)
    await ask(expired, fakeStrava({ 'https://www.strava.com/oauth/token': () => new Response('', { status: 400 }) }).fetcher)
    await ask(sealedTokens, (() => Promise.reject(new DOMException('timed out', 'TimeoutError'))) as typeof fetch)
    await ask(sealedTokens, fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response('not json') }).fetcher)
    expect(logged).toEqual([])
  })

  it('Strava not set up, accounts on: signed out needs an account; signed in hears it isn’t set up', async () => {
    const noStrava = { DATABASE_URL: ACC.DATABASE_URL, AUTH_COOKIE_KEY: ACC.AUTH_COOKIE_KEY, AUTH_CODE_PEPPER: ACC.AUTH_CODE_PEPPER }
    expect((await run(reqH('/api/strava?action=status'), noStrava, fakeStrava({}).fetcher, noDb)).status).toBe(401)
    expect(await (await run(reqH('/api/strava?action=status', { headers: { cookie: await signedIn() } }), noStrava)).json()).toEqual({ configured: false, connected: false })
  })

  it('connect seals the account into the state cookie, and the callback connects on it alone, with no session cookie', async () => {
    const res = await run(reqH('/api/strava?action=connect', { headers: { cookie: await signedIn() } }))
    const state = new URL(res.headers.get('location') ?? '').searchParams.get('state') ?? ''
    const set = res.headers.getSetCookie().find((c) => c.startsWith('kr_strava_state=')) ?? ''
    expect(set).toMatch(/; SameSite=Lax; Max-Age=600$/)
    expect(state.length).toBeGreaterThan(10)
    expect(set).not.toContain(state)
    const sealed = set.split(';')[0] ?? ''
    const { fetcher } = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(tokens()) })
    const cb = await run(reqH(`/api/strava?action=callback&state=${state}&code=c&scope=activity:read_all`, { headers: { cookie: sealed } }), ACC, fetcher)
    expect(cb.headers.get('location')).toBe('/#/strava?result=connected')
    expect(cb.headers.getSetCookie().some((c) => c.startsWith('kr_strava=') && !c.startsWith('kr_strava=;'))).toBe(true)
  })

  it('the callback refuses a plain state, an old one, one from before a generation bump, and a revoked account, without calling Strava', async () => {
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(tokens()) })
    const back = async (cookieHeader: string, state: string, env = ACC, at = NOW) =>
      (await handle(reqH(`/api/strava?action=callback&state=${state}&code=c&scope=activity:read_all`, { headers: { cookie: cookieHeader } }), env, () => at, fetcher, getDb)).headers.get('location')
    expect(await back('kr_strava_state=s1', 's1')).toBe('/#/strava?result=state')
    const res = await run(reqH('/api/strava?action=connect', { headers: { cookie: await signedIn() } }))
    const state = new URL(res.headers.get('location') ?? '').searchParams.get('state') ?? ''
    const sealed = (res.headers.getSetCookie().find((c) => c.startsWith('kr_strava_state=')) ?? '').split(';')[0] ?? ''
    expect(await back(sealed, 'other')).toBe('/#/strava?result=state')
    expect(await back(sealed, state, ACC, NOW + 601)).toBe('/#/strava?result=state')
    expect(await back(sealed, state, { ...ACC, AUTH_KEY_GENERATION: '2' })).toBe('/#/strava?result=account')
    await revokeAccount(db, 't1', NOW)
    expect(await back(sealed, state)).toBe('/#/strava?result=account')
    expect(calls).toHaveLength(0)
  })

  it('the callback refuses a sealed state whose time isn’t a number, or is more than five minutes ahead, without calling Strava', async () => {
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(tokens()) })
    const forged = async (iat: unknown) => `kr_strava_state=${await seal({ k: 'strava-state', state: 's1', sub: 't1', iat, gen: 1 }, ACC.AUTH_COOKIE_KEY!, 'kr-strava-state')}`
    const back = async (cookieHeader: string) => (await run(reqH('/api/strava?action=callback&state=s1&code=c&scope=activity:read_all', { headers: { cookie: cookieHeader } }), ACC, fetcher)).headers.get('location')
    expect(await back(await forged(String(NOW)))).toBe('/#/strava?result=state')
    expect(await back(await forged(NOW + 301))).toBe('/#/strava?result=state')
    expect(calls).toHaveLength(0)
    // The edge itself still connects: five minutes of clock skew are allowed.
    expect(await back(await forged(NOW + 300))).toBe('/#/strava?result=connected')
  })

  it('disconnect takes a same-origin request only', async () => {
    const c = await signedIn()
    const sealedTokens = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const { fetcher } = fakeStrava({ 'https://www.strava.com/oauth/deauthorize': () => new Response('{}') })
    const evil = await run(reqH('/api/strava?action=disconnect', { method: 'POST', headers: { origin: 'https://evil.example', cookie: `${c}; kr_strava=${sealedTokens}` } }), ACC, fetcher)
    expect(evil.status).toBe(403)
    const ok = await run(reqH('/api/strava?action=disconnect', { method: 'POST', headers: { origin: ORIGIN, cookie: `${c}; kr_strava=${sealedTokens}` } }), ACC, fetcher)
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ connected: false, revoked: true })
  })

  it('a phone’s existing Strava cookie, sealed before accounts, still opens once signed in, and is bound to that account from then on', async () => {
    const sealedTokens = await seal(tokens(), ENV.STRAVA_COOKIE_KEY)
    const res = await run(reqH('/api/strava?action=status', { headers: { cookie: `${await signedIn()}; kr_strava=${sealedTokens}` } }))
    expect(await res.json()).toEqual({ configured: true, connected: true })
    const rebound = stravaValue(res)
    expect(await unseal(rebound, ENV.STRAVA_COOKIE_KEY)).toEqual({ k: 'strava', sub: 't1', tokens: tokens() })
    await mintAccount(db, { id: 't2', name: 'Sam', role: 'tester', hash: 'b'.repeat(64), at: NOW - 100 })
    const other = await run(reqH('/api/strava?action=status', { headers: { cookie: `${await signedIn('t2')}; kr_strava=${rebound}` } }))
    expect(await other.json()).toEqual({ configured: true, connected: false })
  })

  /** The kr_strava value a response sets ('' for a clear, undefined for none). */
  const stravaValue = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith('kr_strava='))?.split(';')[0]?.slice('kr_strava='.length)

  it('the callback binds the tokens to the account in the state cookie', async () => {
    const res = await run(reqH('/api/strava?action=connect', { headers: { cookie: await signedIn() } }))
    const state = new URL(res.headers.get('location') ?? '').searchParams.get('state') ?? ''
    const sealed = (res.headers.getSetCookie().find((c) => c.startsWith('kr_strava_state=')) ?? '').split(';')[0] ?? ''
    const { fetcher } = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(tokens()) })
    const cb = await run(reqH(`/api/strava?action=callback&state=${state}&code=c&scope=activity:read_all`, { headers: { cookie: sealed } }), ACC, fetcher)
    expect(await unseal(stravaValue(cb), ENV.STRAVA_COOKIE_KEY)).toEqual({ k: 'strava', sub: 't1', tokens: tokens() })
  })

  it('another account’s Strava cookie reads not connected and is cleared: status, activities and disconnect never use its tokens', async () => {
    await mintAccount(db, { id: 't2', name: 'Sam', role: 'tester', hash: 'b'.repeat(64), at: NOW - 100 })
    const alexs = await seal({ k: 'strava', sub: 't1', tokens: tokens() }, ENV.STRAVA_COOKIE_KEY)
    const sam = `${await signedIn('t2')}; kr_strava=${alexs}`
    const { fetcher, calls } = fakeStrava({ 'https://www.strava.com/': () => new Response('[]') })
    const status = await run(reqH('/api/strava?action=status', { headers: { cookie: sam } }), ACC, fetcher)
    expect(await status.json()).toEqual({ configured: true, connected: false })
    expect(stravaValue(status)).toBe('')
    const activities = await run(reqH('/api/strava?action=activities&after=0', { headers: { cookie: sam } }), ACC, fetcher)
    expect(activities.status).toBe(401)
    expect(stravaValue(activities)).toBe('')
    const disconnect = await run(reqH('/api/strava?action=disconnect', { method: 'POST', headers: { origin: ORIGIN, cookie: sam } }), ACC, fetcher)
    expect(await disconnect.json()).toEqual({ connected: false, revoked: false })
    expect(stravaValue(disconnect)).toBe('')
    expect(calls).toHaveLength(0)
    // Its own account still reads it.
    expect(await (await run(reqH('/api/strava?action=status', { headers: { cookie: `${await signedIn('t1')}; kr_strava=${alexs}` } }), ACC, fetcher)).json()).toEqual({ configured: true, connected: true })
  })

  describe('one browsing context, end to end through both functions', () => {
    const TESTER = (body: string) => body + checkSymbol(body)
    const A_CODE = TESTER('7K3MQ9X2T4HB8RD')
    const B_CODE = TESTER('1A2B3C4D5E6F7G8')
    /** A cookie jar: applies each answer's Set-Cookie, sends what it holds. */
    function context() {
      const jar = new Map<string, string>()
      return {
        header: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
        take(res: Response) {
          for (const c of res.headers.getSetCookie()) {
            const [pair = '', ...attrs] = c.split(';')
            const [name = '', ...value] = pair.split('=')
            if (attrs.some((a) => a.trim() === 'Max-Age=0')) jar.delete(name)
            else jar.set(name, value.join('='))
          }
          return res
        },
        has: (name: string) => jar.has(name),
      }
    }
    const auth = async (ctx: ReturnType<typeof context>, action: string, body?: unknown, env: FunctionEnv = ACC) => {
      const init: RequestInit =
        body === undefined
          ? { headers: { cookie: ctx.header() } }
          : { method: 'POST', headers: { cookie: ctx.header(), origin: ORIGIN, 'content-type': 'application/json', 'x-real-ip': '203.0.113.9' }, body: JSON.stringify(body) }
      return ctx.take(await authHandle(new Request(`${ORIGIN}/api/auth?action=${action}`, init), env, () => NOW, getDb))
    }
    const strava = async (ctx: ReturnType<typeof context>, path: string, env: FunctionEnv = ACC, fetcher = fakeStrava({ 'https://www.strava.com/api/v3/athlete/activities': () => new Response('[{"id":1}]') }).fetcher) =>
      ctx.take(await run(reqH(path, { headers: { cookie: ctx.header() } }), env, fetcher))

    async function connected(ctx: ReturnType<typeof context>) {
      const connect = await strava(ctx, '/api/strava?action=connect')
      const state = new URL(connect.headers.get('location') ?? '').searchParams.get('state') ?? ''
      const { fetcher } = fakeStrava({ 'https://www.strava.com/oauth/token': tokenResponse(tokens()) })
      await strava(ctx, `/api/strava?action=callback&state=${state}&code=c&scope=activity:read_all`, ACC, fetcher)
      expect(await (await strava(ctx, '/api/strava?action=status')).json()).toEqual({ configured: true, connected: true })
    }

    beforeEach(async () => {
      await db.reset()
      await mintAccount(db, { id: 'a', name: 'Alex', role: 'tester', hash: await hashCode(ACC.AUTH_CODE_PEPPER!, A_CODE), at: NOW - 100 })
      await mintAccount(db, { id: 'b', name: 'Sam', role: 'tester', hash: await hashCode(ACC.AUTH_CODE_PEPPER!, B_CODE), at: NOW - 100 })
    })

    it('A is revoked, Settings asks me, then B redeems: B never sees A’s Strava', async () => {
      const ctx = context()
      expect((await auth(ctx, 'redeem', { code: A_CODE })).status).toBe(200)
      await connected(ctx)
      await revokeAccount(db, 'a', NOW)
      expect(await (await auth(ctx, 'me')).json()).toEqual({ configured: true, signedIn: false })
      expect((await auth(ctx, 'redeem', { code: B_CODE })).status).toBe(200)
      expect(ctx.has('kr_strava')).toBe(false)
      expect(await (await strava(ctx, '/api/strava?action=status')).json()).toEqual({ configured: true, connected: false })
      expect((await strava(ctx, '/api/strava?action=activities&after=0')).status).toBe(401)
    })

    it('a generation bump, then a gated call, then B redeems: B never sees A’s Strava', async () => {
      const ctx = context()
      await auth(ctx, 'redeem', { code: A_CODE })
      await connected(ctx)
      const bumped = { ...ACC, AUTH_KEY_GENERATION: '2' }
      expect((await strava(ctx, '/api/strava?action=status', bumped)).status).toBe(401)
      expect((await auth(ctx, 'redeem', { code: B_CODE }, bumped)).status).toBe(200)
      expect(await (await strava(ctx, '/api/strava?action=status', bumped)).json()).toEqual({ configured: true, connected: false })
    })

    it('a generation bump, then the same account redeems again: its Strava connection stays', async () => {
      const ctx = context()
      await auth(ctx, 'redeem', { code: A_CODE })
      await connected(ctx)
      const bumped = { ...ACC, AUTH_KEY_GENERATION: '2' }
      expect(await (await auth(ctx, 'me', undefined, bumped)).json()).toEqual({ configured: true, signedIn: false })
      await auth(ctx, 'redeem', { code: A_CODE }, bumped)
      expect(await (await strava(ctx, '/api/strava?action=status', bumped)).json()).toEqual({ configured: true, connected: true })
    })
  })
})
