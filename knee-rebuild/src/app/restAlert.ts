import { useEffect, useState } from 'react'
import { restAlertAt, type Rest } from '../rules/restAlert.ts'

/*
 * The rest alert on a locked iPhone (M-N3). One notification at a time, under one id: a new set moves
 * it, Skip and the end of the session take it away. iOS holds it, so it sounds with the app suspended.
 */

const ID = 1

/** The slice of @capacitor/local-notifications this uses; a stand-in in tests. */
export interface Notifier {
  checkPermissions(): Promise<{ display: string }>
  requestPermissions(): Promise<{ display: string }>
  schedule(options: { notifications: { id: number; title: string; body: string; sound: string; schedule: { at: Date } }[] }): Promise<unknown>
  cancel(options: { notifications: { id: number }[] }): Promise<void>
  removeDeliveredNotificationsById(options: { ids: number[] }): Promise<void>
}

/** What came of asking: `superseded` when a later ask replaced this one before it was done. */
export type RestAlertOutcome = 'set' | 'none' | 'denied' | 'failed' | 'superseded'

/**
 * Asks run one after another and only the last one counts: the permission question can stay open
 * while the next set is logged, and an old answer must not schedule an old rest.
 */
export function restAlerter(load: () => Promise<{ notifier: Notifier }>, clock: () => number = Date.now) {
  let latest = 0
  let queue: Promise<unknown> = Promise.resolve()
  async function run(ask: number, at: number | null): Promise<RestAlertOutcome> {
    if (ask !== latest) return 'superseded'
    try {
      const { notifier } = await load()
      await notifier.cancel({ notifications: [{ id: ID }] })
      await notifier.removeDeliveredNotificationsById({ ids: [ID] })
      if (at === null) return 'none'
      let { display } = await notifier.checkPermissions()
      if (display.startsWith('prompt')) display = (await notifier.requestPermissions()).display
      if (display !== 'granted') return 'denied'
      if (ask !== latest) return 'superseded'
      // The rest can end while the permission question is open; iOS would sound a past time at once.
      if (at <= clock()) return 'none'
      await notifier.schedule({ notifications: [{ id: ID, title: 'Rest is up', body: 'Next set.', sound: 'default', schedule: { at: new Date(at) } }] })
      return 'set'
    } catch {
      return 'failed'
    }
  }
  return (at: number | null): Promise<RestAlertOutcome> => {
    const ask = ++latest
    const done = queue.then(() => run(ask, at))
    queue = done
    return done
  }
}

const ask = import.meta.env.MODE === 'ios'
  ? // The plugin stays inside an object: it is a proxy that answers to any name, `then` included, so awaiting it bare never settles.
    restAlerter(async () => ({ notifier: (await import('@capacitor/local-notifications')).LocalNotifications }))
  : null

/** The rest the alert was last asked for. It outlives the runner, as the alert does: Settings and a reopened runner read it. */
let current: Rest | null = null

/** Takes the alert away: the session was finished, ended or discarded mid-rest, or the log under it was erased or replaced. */
export function clearRestAlert(): void {
  current = null
  void ask?.(null)
}

/** The rest setting changed, perhaps with a rest running and the runner closed: the alert moves with it. */
export function moveRestAlert(seconds: number): void {
  if (!ask || current === null) return
  current = { ...current, seconds }
  void ask(restAlertAt(current, Date.now()))
}

/** The rest last skipped, for a runner reopened during it, so it isn't alerted for after all. Always null in the web app. */
export function skippedBefore(): number | null {
  return current?.skipped ?? null
}

/** Why the phone won't alert, in words for under the timer; null when it will, or nothing asked it to. */
export function restAlertProblem(outcome: RestAlertOutcome): string | null {
  if (outcome === 'denied') return 'No alert with the phone locked: notifications are off for Knee in iPhone Settings.'
  if (outcome === 'failed') return 'No alert with the phone locked this time: iOS didn’t take it. The timer here still counts.'
  return null
}

/**
 * Keeps the alert at the end of the current rest. Leaving the runner keeps it (the rest goes on);
 * the web app does nothing here. Returns why there is no alert, if there should be one.
 */
export function useRestAlert(startedAt: number | null, skipped: number | null, seconds: number, setsLeft: boolean): string | null {
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (!ask) return
    let live = true
    current = { startedAt, skipped, seconds, setsLeft }
    void ask(restAlertAt(current, Date.now())).then((outcome) => {
      if (live && outcome !== 'superseded') setProblem(restAlertProblem(outcome))
    })
    return () => {
      live = false
    }
  }, [startedAt, skipped, seconds, setsLeft])
  return problem
}
