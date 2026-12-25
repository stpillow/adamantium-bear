import { describe, expect, it } from 'vitest'
import { restAlerter, restAlertProblem, type Notifier } from './restAlert.ts'

/** iOS as the plugin shows it: what is pending, and every call in order. */
function phone(display: string, over: Partial<Notifier> = {}) {
  const calls: string[] = []
  let pending: Date | null = null
  const notifier: Notifier = {
    checkPermissions: async () => ({ display }),
    requestPermissions: async () => {
      calls.push('request')
      return { display: 'granted' }
    },
    schedule: async ({ notifications }) => {
      calls.push('schedule')
      pending = notifications[0]?.schedule.at ?? null
    },
    cancel: async () => {
      calls.push('cancel')
      pending = null
    },
    removeDeliveredNotificationsById: async () => undefined,
    ...over,
  }
  return { load: async () => ({ notifier }), calls, pending: () => pending?.getTime() ?? null }
}

describe('restAlerter', () => {
  it('schedules the end of the rest, and a new rest replaces it', async () => {
    const p = phone('granted')
    const ask = restAlerter(p.load, () => 0)
    expect(await ask(90_000)).toBe('set')
    expect(p.pending()).toBe(90_000)
    expect(await ask(200_000)).toBe('set')
    expect(p.pending()).toBe(200_000)
  })
  it('null takes it away and never asks for permission', async () => {
    const p = phone('prompt')
    const ask = restAlerter(p.load, () => 0)
    expect(await ask(null)).toBe('none')
    expect(p.calls).toEqual(['cancel'])
  })
  it('asks for permission the first time; a refusal schedules nothing', async () => {
    const first = phone('prompt')
    expect(await restAlerter(first.load, () => 0)(90_000)).toBe('set')
    expect(first.calls).toEqual(['cancel', 'request', 'schedule'])
    const refused = phone('prompt', { requestPermissions: async () => ({ display: 'denied' }) })
    expect(await restAlerter(refused.load, () => 0)(90_000)).toBe('denied')
    expect(refused.calls).not.toContain('schedule')
  })
  it('skipping the rest while the permission question is open leaves nothing pending', async () => {
    let answer: (v: { display: string }) => void = () => undefined
    const p = phone('prompt', { requestPermissions: () => new Promise((resolve) => (answer = resolve)) })
    const ask = restAlerter(p.load, () => 0)
    const first = ask(90_000)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const skip = ask(null)
    answer({ display: 'granted' })
    expect(await first).toBe('superseded')
    expect(await skip).toBe('none')
    expect(p.pending()).toBeNull()
  })
  it('a rest that ended while the question was open does not sound late', async () => {
    const p = phone('prompt')
    expect(await restAlerter(p.load, () => 90_000)(90_000)).toBe('none')
    expect(p.calls).not.toContain('schedule')
  })
  it('a failure is an answer, and the next ask still runs', async () => {
    let fail = true
    const p = phone('granted')
    const ask = restAlerter(async () => {
      if (fail) throw new Error('no plugin')
      return p.load()
    }, () => 0)
    expect(await ask(90_000)).toBe('failed')
    fail = false
    expect(await ask(90_000)).toBe('set')
  })
  it('says why in words only when an alert was wanted and is not coming', () => {
    expect(restAlertProblem('denied')).toMatch(/iPhone Settings/)
    expect(restAlertProblem('failed')).toMatch(/timer here still counts/)
    for (const fine of ['set', 'none', 'superseded'] as const) expect(restAlertProblem(fine)).toBeNull()
  })
})
