import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACTION_TIMEOUT_MS, CHECK_TIMEOUT_MS, accountStatus, keptAccount, keptRaw, parseKept, readAnswer, redeem, redeemCode, replacesKept, signOut, signOutSteps, subscribeAccount, timeoutSignal, type AccountIo } from './account.ts'

type Route = (url: string, init?: RequestInit) => Response | Promise<Response>
const jsonRes = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const html = () => new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } })

/** A request that never gets an answer (a stalled connection): it ends only when its deadline does, as fetch ends. */
const stalled: Route = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
  })

/**
 * A phone: its storage, whether it thinks it's online, and the app's own function answering by URL.
 * Each call's deadline is recorded (`deadlines`, in milliseconds) and kept out of `calls`; with
 * `timeUp` every deadline runs out at once, so a stalled request ends the way a real one does.
 */
function phone(routes: Record<string, Route>, opts: { online?: boolean; stored?: Record<string, string>; storageThrows?: boolean; timeUp?: boolean } = {}) {
  const store = new Map(Object.entries(opts.stored ?? {}))
  const calls: { url: string; init?: RequestInit }[] = []
  const deadlines: number[] = []
  const io: AccountIo = {
    deadline: (ms) => {
      deadlines.push(ms)
      const controller = new AbortController()
      if (opts.timeUp) setTimeout(() => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')), 0)
      return controller.signal
    },
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      const { signal: _signal, ...sent } = init ?? {}
      calls.push(init ? { url, init: sent } : { url, init })
      const route = routes[url]
      if (!route) throw new TypeError('Load failed')
      return route(url, init)
    }) as typeof fetch,
    storage: () =>
      opts.storageThrows
        ? {
            getItem: () => {
              throw new Error('SecurityError')
            },
            setItem: () => {
              throw new Error('QuotaExceededError')
            },
          }
        : { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    online: () => opts.online ?? true,
  }
  return { io, calls, store, deadlines }
}
const ME = '/api/auth?action=me'
const SIGNED_IN = { configured: true, signedIn: true, name: 'Alex', role: 'tester' }
const KEPT = { 'knee-rebuild:account': JSON.stringify(SIGNED_IN) }

describe('readAnswer', () => {
  it('reads only what the function sends', () => {
    expect(readAnswer(SIGNED_IN)).toEqual(SIGNED_IN)
    expect(readAnswer({ configured: false })).toEqual({ configured: false, signedIn: false })
    expect(readAnswer({ configured: true, signedIn: false, problem: 'setup' })).toEqual({ configured: true, signedIn: false, problem: 'setup' })
    expect(readAnswer({ configured: true, signedIn: true, name: 'A', role: 'owner' })).toBeNull()
    expect(readAnswer({ configured: true, signedIn: true, role: 'tester' })).toBeNull()
    expect(readAnswer('x')).toBeNull()
    expect(readAnswer({ error: 'x' })).toBeNull()
  })
  it('takes a name of 40 characters at most, the database’s own limit', () => {
    expect(readAnswer({ ...SIGNED_IN, name: 'n'.repeat(40) })).toEqual({ ...SIGNED_IN, name: 'n'.repeat(40) })
    expect(readAnswer({ ...SIGNED_IN, name: 'n'.repeat(41) })).toBeNull()
  })
})

describe('accountStatus', () => {
  it('asks the function, keeps its answer, and says it came from the server', async () => {
    const { io, calls, store } = phone({ [ME]: () => jsonRes(200, SIGNED_IN) })
    expect(await accountStatus(io)).toEqual({ answer: SIGNED_IN, from: 'server', online: true })
    expect(calls).toEqual([{ url: ME, init: { credentials: 'same-origin' } }])
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
  })

  it('offline: the kept answer, with no call made', async () => {
    const { io, calls } = phone({}, { online: false, stored: KEPT })
    expect(await accountStatus(io)).toEqual({ answer: SIGNED_IN, from: 'cache', online: false })
    expect(calls).toEqual([])
    expect(await accountStatus(phone({}, { online: false }).io)).toEqual({ answer: null, from: 'cache', online: false })
  })

  it('no function (a static preview answers HTML): what was kept, or nothing, never signed out', async () => {
    expect(await accountStatus(phone({ [ME]: html }).io)).toEqual({ answer: null, from: 'cache', online: true })
    const kept = phone({ [ME]: html }, { stored: KEPT })
    expect(await accountStatus(kept.io)).toEqual({ answer: SIGNED_IN, from: 'cache', online: true })
  })

  it('a failed fetch while the phone thinks it is online keeps the signed-in answer, and says the check failed', async () => {
    const { io, store } = phone({}, { stored: KEPT })
    expect(await accountStatus(io)).toEqual({ answer: SIGNED_IN, from: 'cache', online: true, check: 'failed' })
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
  })

  it('a check that gets no answer ends at its deadline (hardening rob-4): the kept answer, said as timed out, never a wait without end', async () => {
    const { io, store, deadlines } = phone({ [ME]: stalled }, { stored: KEPT, timeUp: true })
    expect(await accountStatus(io)).toEqual({ answer: SIGNED_IN, from: 'cache', online: true, check: 'timed-out' })
    expect(deadlines).toEqual([CHECK_TIMEOUT_MS])
    expect(CHECK_TIMEOUT_MS).toBe(8_000)
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
    // With nothing kept there is nothing to show, as before.
    expect(await accountStatus(phone({ [ME]: stalled }, { timeUp: true }).io)).toEqual({ answer: null, from: 'cache', online: true, check: 'timed-out' })
  })

  it('an answer whose body stalls after its headers ends at the same deadline', async () => {
    const half = () =>
      ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
      }) as unknown as Response
    const { io } = phone({ [ME]: half }, { stored: KEPT, timeUp: true })
    expect((await accountStatus(io)).answer).toEqual(SIGNED_IN)
  })

  it('every call carries a deadline, and an answer in time is read as before', async () => {
    const { io, deadlines } = phone({ [ME]: () => jsonRes(200, SIGNED_IN) })
    expect(await accountStatus(io)).toEqual({ answer: SIGNED_IN, from: 'server', online: true })
    expect(deadlines).toEqual([CHECK_TIMEOUT_MS])
  })

  it('passes a problem through without keeping it', async () => {
    const { io, store } = phone({ [ME]: () => jsonRes(503, { error: 'x', problem: 'unavailable' }) }, { stored: KEPT })
    // A 503 carries no `configured`, so it reads as no answer: the kept one shows.
    expect((await accountStatus(io)).answer).toEqual(SIGNED_IN)
    const setup = phone({ [ME]: () => jsonRes(200, { configured: true, signedIn: false, problem: 'setup' }) }, { stored: KEPT })
    expect((await accountStatus(setup.io)).answer).toEqual({ configured: true, signedIn: false, problem: 'setup' })
    expect(JSON.parse(setup.store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
    expect(store.size).toBe(1)
    const nothingKept = phone({ [ME]: () => jsonRes(503, { error: 'x', problem: 'unavailable' }) })
    expect(await accountStatus(nothingKept.io)).toEqual({ answer: { configured: true, signedIn: false, problem: 'unavailable' }, from: 'server', online: true })
    expect(nothingKept.store.size).toBe(0)
  })

  it('tolerates storage that throws', async () => {
    expect(await accountStatus(phone({ [ME]: () => jsonRes(200, SIGNED_IN) }, { storageThrows: true }).io)).toEqual({ answer: SIGNED_IN, from: 'server', online: true })
    expect(await accountStatus(phone({}, { online: false, storageThrows: true }).io)).toEqual({ answer: null, from: 'cache', online: false })
  })
})

describe('redeemCode', () => {
  const REDEEM = '/api/auth?action=redeem'
  it('posts the code as JSON to its own origin and keeps the answer', async () => {
    const { io, calls, store } = phone({ [REDEEM]: () => jsonRes(200, SIGNED_IN) })
    expect(await redeemCode('7K3M-Q9X2-T4HB-8RD7', io)).toEqual({ ok: true, answer: SIGNED_IN })
    expect(calls[0]?.init).toEqual({ method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{"code":"7K3M-Q9X2-T4HB-8RD7"}' })
    expect(store.has('knee-rebuild:account')).toBe(true)
  })
  it('passes refusals through: 401, 429, a half-set deployment, an unreachable database, no network', async () => {
    const r = (res: () => Response) => redeemCode('x', phone({ [REDEEM]: res }).io)
    expect(await r(() => jsonRes(401, { error: 'x' }))).toEqual({ ok: false, status: 401 })
    expect(await r(() => jsonRes(429, { error: 'x' }))).toEqual({ ok: false, status: 429 })
    expect(await r(() => jsonRes(503, { configured: true, error: 'x', problem: 'setup' }))).toEqual({ ok: false, status: 503, problem: 'setup' })
    expect(await r(() => jsonRes(503, { error: 'x', problem: 'unavailable' }))).toEqual({ ok: false, status: 503, problem: 'unavailable' })
    expect(await r(html)).toEqual({ ok: false, status: 200 })
    expect(await redeemCode('x', phone({}).io)).toEqual({ ok: false, status: 'network' })
  })
  it('a redeem that gets no answer ends at its deadline and says so, apart from no network at all', async () => {
    const { io, store, deadlines } = phone({ [REDEEM]: stalled }, { timeUp: true })
    expect(await redeemCode('7K3M-Q9X2-T4HB-8RD7', io)).toEqual({ ok: false, status: 'timeout' })
    expect(deadlines).toEqual([ACTION_TIMEOUT_MS])
    expect(ACTION_TIMEOUT_MS).toBe(10_000)
    expect(store.has('knee-rebuild:account')).toBe(false)
  })
  /** A 200 whose JSON body never arrives: the headers (and any Set-Cookie) landed, the body died at the deadline. */
  const half: Route = (_url, init) =>
    ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        }),
    }) as unknown as Response
  it('a redeem whose body stalls after its headers is a timeout too, not "the server answered 200"', async () => {
    const { io, store } = phone({ [REDEEM]: half }, { timeUp: true })
    expect(await redeemCode('7K3M-Q9X2-T4HB-8RD7', io)).toEqual({ ok: false, status: 'timeout' })
    expect(store.has('knee-rebuild:account')).toBe(false)
  })
  it('after a redeem that timed out the account is asked once: a sign-in that did land is shown and kept', async () => {
    const { io, calls, store } = phone({ [REDEEM]: half, [ME]: () => jsonRes(200, SIGNED_IN) }, { timeUp: true })
    expect(await redeem('7K3M-Q9X2-T4HB-8RD7', io)).toEqual({ ok: true, answer: SIGNED_IN })
    expect(calls.map((c) => c.url)).toEqual([REDEEM, ME])
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
  })
  it('and one that did not land stays a timeout; any other refusal asks nothing more', async () => {
    const out = phone({ [REDEEM]: stalled, [ME]: () => jsonRes(200, { configured: true, signedIn: false }) }, { timeUp: true })
    expect(await redeem('7K3M-Q9X2-T4HB-8RD7', out.io)).toEqual({ ok: false, status: 'timeout' })
    const refused = phone({ [REDEEM]: () => jsonRes(401, { error: 'x' }), [ME]: () => jsonRes(200, SIGNED_IN) })
    expect(await redeem('7K3M-Q9X2-T4HB-8RD7', refused.io)).toEqual({ ok: false, status: 401 })
    expect(refused.calls.map((c) => c.url)).toEqual([REDEEM])
  })
  it('an answer that reads signed in but isn’t a 2xx signs nothing in and keeps nothing', async () => {
    const { io, store } = phone({ [REDEEM]: () => jsonRes(500, SIGNED_IN) })
    expect(await redeemCode('7K3M-Q9X2-T4HB-8RD7', io)).toEqual({ ok: false, status: 500 })
    expect(store.has('knee-rebuild:account')).toBe(false)
  })
})

describe('signing out', () => {
  const STATUS = '/api/strava?action=status'
  const DISCONNECT = '/api/strava?action=disconnect'
  const SIGN_OUT = '/api/auth?action=sign-out'

  it('revokes a connected Strava first, then signs out', () => {
    expect(signOutSteps(true)).toEqual(['strava-disconnect', 'sign-out'])
    expect(signOutSteps(false)).toEqual(['sign-out'])
  })

  it('in that order, and keeps the signed-out answer', async () => {
    const { io, calls, store } = phone(
      {
        [STATUS]: () => jsonRes(200, { configured: true, connected: true }),
        [DISCONNECT]: () => jsonRes(200, { connected: false, revoked: true }),
        [SIGN_OUT]: () => jsonRes(200, { configured: true, signedIn: false }),
      },
      { stored: KEPT },
    )
    expect(await signOut(io)).toEqual({ ok: true, strava: 'revoked' })
    expect(calls.map((c) => c.url)).toEqual([STATUS, DISCONNECT, SIGN_OUT])
    expect(calls[2]?.init?.method).toBe('POST')
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual({ configured: true, signedIn: false })
  })

  it('with no Strava connection, only signs out; a refused gate still signed this context out', async () => {
    const { io, calls } = phone({ [STATUS]: () => jsonRes(200, { configured: true, connected: false }), [SIGN_OUT]: () => jsonRes(401, { error: 'x', account: 'required' }) })
    expect(await signOut(io)).toEqual({ ok: true, strava: 'none' })
    expect(calls.map((c) => c.url)).toEqual([STATUS, SIGN_OUT])
  })

  it('a Strava revoke that fails still signs out, and says Strava didn’t confirm', async () => {
    const { io } = phone({ [STATUS]: () => jsonRes(200, { configured: true, connected: true }), [DISCONNECT]: () => jsonRes(502, { error: 'x' }), [SIGN_OUT]: () => jsonRes(200, {}) })
    expect(await signOut(io)).toEqual({ ok: true, strava: 'not-confirmed' })
  })

  it('when Strava’s connection can’t be read, signs out but never says Strava is fine', async () => {
    const unread: [string, Route][] = [
      ['database blip', () => jsonRes(503, { error: 'x', account: 'unavailable' })],
      ['half set', () => jsonRes(503, { error: 'x', account: 'setup' })],
      ['refused gate', () => jsonRes(401, { error: 'x', account: 'required' })],
      ['server error', () => jsonRes(500, { error: 'x' })],
      ['not JSON', html],
      ['unreadable JSON', () => jsonRes(200, { configured: 'yes' })],
      ['dropped fetch', () => {
        throw new TypeError('Load failed')
      }],
    ]
    for (const [label, route] of unread) {
      const { io, calls } = phone({ [STATUS]: route, [SIGN_OUT]: () => jsonRes(200, { configured: true, signedIn: false }) })
      expect(await signOut(io), label).toEqual({ ok: true, strava: 'not-confirmed' })
      expect(calls.map((c) => c.url), label).toEqual([STATUS, SIGN_OUT])
    }
  })

  it('Strava not set up on this deployment: nothing to disconnect', async () => {
    const { io } = phone({ [STATUS]: () => jsonRes(200, { configured: false, connected: false }), [SIGN_OUT]: () => jsonRes(200, { configured: true, signedIn: false }) })
    expect(await signOut(io)).toEqual({ ok: true, strava: 'none' })
  })

  it('a sign-out answered by something that isn’t the function (HTML) is not a sign-out: the cookie was never cleared', async () => {
    const { io, store } = phone({ [STATUS]: () => jsonRes(200, { configured: true, connected: false }), [SIGN_OUT]: html }, { stored: KEPT })
    expect(await signOut(io)).toEqual({ ok: false })
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
  })

  it('a sign-out that gets no answer ends at its deadline: not signed out, and the kept answer stays', async () => {
    const { io, store, deadlines } = phone({ [STATUS]: () => jsonRes(200, { configured: true, connected: false }), [SIGN_OUT]: stalled }, { stored: KEPT, timeUp: true })
    expect(await signOut(io)).toEqual({ ok: false })
    expect(deadlines).toEqual([ACTION_TIMEOUT_MS, ACTION_TIMEOUT_MS])
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
  })

  it('a Strava status or revoke that gets no answer does not hold sign-out: it signs out and never says Strava is fine', async () => {
    const status = phone({ [STATUS]: stalled, [SIGN_OUT]: () => jsonRes(200, { ok: true }) }, { stored: KEPT, timeUp: true })
    expect(await signOut(status.io)).toEqual({ ok: true, strava: 'not-confirmed' })
    const revoke = phone({ [STATUS]: () => jsonRes(200, { configured: true, connected: true }), [DISCONNECT]: stalled, [SIGN_OUT]: () => jsonRes(200, { ok: true }) }, { stored: KEPT, timeUp: true })
    expect(await signOut(revoke.io)).toEqual({ ok: true, strava: 'not-confirmed' })
    expect(revoke.deadlines).toEqual([ACTION_TIMEOUT_MS, ACTION_TIMEOUT_MS, ACTION_TIMEOUT_MS])
  })

  it('no network: not signed out, and the kept answer stays', async () => {
    const { io, store } = phone({}, { stored: KEPT })
    expect(await signOut(io)).toEqual({ ok: false })
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
  })
})

describe('the kept answer and its listeners (M-U3: it sets the engine mode)', () => {
  it('keptRaw and keptAccount read what is stored, and survive a storage that throws', () => {
    const { io } = phone({}, { stored: KEPT })
    expect(keptRaw(io)).toBe(KEPT['knee-rebuild:account'])
    expect(keptAccount(io)).toEqual(SIGNED_IN)
    const broken = phone({}, { storageThrows: true })
    expect(keptRaw(broken.io)).toBeNull()
    expect(keptAccount(broken.io)).toBeNull()
    expect(keptRaw({ storage: () => null })).toBeNull()
    expect(parseKept('{not json')).toBeNull()
    expect(parseKept('')).toBeNull()
  })

  it('a listener hears accountStatus, redeemCode and signOut keep an answer', async () => {
    let heard = 0
    const stop = subscribeAccount(() => {
      heard += 1
    })
    try {
      await accountStatus(phone({ [ME]: () => jsonRes(200, SIGNED_IN) }).io)
      expect(heard).toBe(1)
      await redeemCode('X', phone({ '/api/auth?action=redeem': () => jsonRes(200, { ...SIGNED_IN, role: 'admin' }) }).io)
      expect(heard).toBe(2)
      await signOut(phone({ '/api/strava?action=status': () => jsonRes(200, { configured: false, connected: false }), '/api/auth?action=sign-out': () => jsonRes(200, { ok: true }) }).io)
      expect(heard).toBe(3)
    } finally {
      stop()
    }
  })

  it('no notice for a problem answer, an HTML page, offline, or a storage that refuses the write', async () => {
    let heard = 0
    const stop = subscribeAccount(() => {
      heard += 1
    })
    try {
      await accountStatus(phone({ [ME]: () => jsonRes(503, { configured: true, signedIn: false, problem: 'unavailable' }) }).io)
      await accountStatus(phone({ [ME]: () => html() }).io)
      await accountStatus(phone({ [ME]: () => jsonRes(200, SIGNED_IN) }, { online: false }).io)
      await accountStatus(phone({ [ME]: () => jsonRes(200, SIGNED_IN) }, { storageThrows: true }).io)
      expect(heard).toBe(0)
    } finally {
      stop()
    }
  })

  it('unsubscribe stops the notices', async () => {
    let heard = 0
    const stop = subscribeAccount(() => {
      heard += 1
    })
    stop()
    await accountStatus(phone({ [ME]: () => jsonRes(200, SIGNED_IN) }).io)
    expect(heard).toBe(0)
  })

  it('a configured:false answer never replaces a kept configured:true one: a tester stays a tester', async () => {
    expect(replacesKept(SIGNED_IN as never, { configured: false, signedIn: false })).toBe(false)
    expect(replacesKept({ configured: true, signedIn: false }, { configured: false, signedIn: false })).toBe(false)
    expect(replacesKept(null, { configured: false, signedIn: false })).toBe(true)
    expect(replacesKept({ configured: false, signedIn: false }, { configured: true, signedIn: false })).toBe(true)
    const { io, store } = phone({ [ME]: () => jsonRes(200, { configured: false }) }, { stored: KEPT })
    const state = await accountStatus(io)
    expect(state.answer).toEqual({ configured: false, signedIn: false })
    expect(JSON.parse(store.get('knee-rebuild:account') ?? 'null')).toEqual(SIGNED_IN)
  })
})

describe('timeoutSignal: the deadline every call to the app’s own function carries', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('uses AbortSignal.timeout where the engine has it', () => {
    const made = new AbortController().signal
    const timeout = vi.fn(() => made)
    vi.stubGlobal('AbortSignal', { timeout })
    expect(timeoutSignal(8_000)).toBe(made)
    expect(timeout).toHaveBeenCalledWith(8_000)
  })

  it('on an engine without it, aborts by a timer of its own, with a TimeoutError as the reason', () => {
    vi.useFakeTimers()
    vi.stubGlobal('AbortSignal', {})
    const signal = timeoutSignal(8_000)
    expect(signal?.aborted).toBe(false)
    vi.advanceTimersByTime(7_999)
    expect(signal?.aborted).toBe(false)
    vi.advanceTimersByTime(1)
    expect(signal?.aborted).toBe(true)
    expect(signal?.reason).toMatchObject({ name: 'TimeoutError' })
  })

  it('on an engine with neither, gives no signal: the call goes out as it always did', () => {
    vi.stubGlobal('AbortSignal', undefined)
    vi.stubGlobal('AbortController', undefined)
    expect(timeoutSignal(8_000)).toBeUndefined()
  })
})
