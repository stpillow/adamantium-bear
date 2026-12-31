import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'
import { serveDist, type StaticServer } from './staticServer.ts'

/*
 * The iPhone app's build (dist-ios/, docs/ios-app.md) in Chromium, talking through Capacitor's own iOS
 * bridge script to a stand-in for the Swift side. It proves what the app asks iOS for and when. The
 * files are served under vercel.json's header as well as the page's own policy, so the stricter of the
 * two decides here; on the phone the page's own is the only one, which is why one test below holds
 * the two to the same sources. It can't prove what iOS does with it: that the alert
 * sounds with the phone locked, that the share sheet saves the file and that the web view runs
 * the page are checks on a phone (docs/ios-app.md).
 */

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const BRIDGE = at('../node_modules/@capacitor/ios/Sources/Capacitor/assets/native-bridge.js')

interface Call {
  plugin: string
  method: string
  options: Record<string, unknown>
}
interface Phone {
  calls: Call[]
  permission: string
  /** What the permission question is answered with. */
  answer: string
  shareFails: string | null
  /** What Apple Health holds; a refused read looks empty too. */
  workouts: Record<string, unknown>[]
  vo2: { value: number; startDate: string }[]
  /** Holds the heart rate back until it is false again. */
  heartWaits: boolean
}

let server: StaticServer
test.beforeAll(async () => {
  server = await serveDist(at('../dist-ios'), at('../vercel.json'))
})
test.afterAll(() => server.close())

/** The Swift side: records every call and answers it the way the plugins do (their Swift sources, v9). */
async function asIphone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const phone = { calls: [] as Call[], permission: 'prompt', answer: 'granted', shareFails: null as string | null, workouts: [] as Record<string, unknown>[], vo2: [] as { value: number; startDate: string }[], heartWaits: false }
    const methods = {
      LocalNotifications: ['checkPermissions', 'requestPermissions', 'schedule', 'cancel', 'removeDeliveredNotificationsById'],
      Filesystem: ['writeFile'],
      Share: ['share'],
      Health: ['isAvailable', 'requestAuthorization', 'queryWorkouts', 'queryAggregated', 'readSamples'],
    }
    const w = window as unknown as Record<string, unknown>
    w.phone = phone
    w.Capacitor = { PluginHeaders: Object.entries(methods).map(([name, list]) => ({ name, methods: list.map((m) => ({ name: m, rtype: 'promise' })) })) }
    interface Message { callbackId: string; pluginId?: string; methodName?: string; options?: Record<string, unknown> }
    const answer = (m: Message): { data?: unknown; error?: { message: string } } => {
      if (m.methodName === 'requestPermissions') phone.permission = phone.answer
      if (m.methodName?.endsWith('Permissions')) return { data: { display: phone.permission } }
      if (m.methodName === 'writeFile') return { data: { uri: `file:///cache/${String(m.options?.path)}` } }
      if (m.methodName === 'isAvailable') return { data: { available: true } }
      if (m.methodName === 'queryWorkouts') return { data: { workouts: phone.workouts } }
      if (m.methodName === 'queryAggregated') {
        // The plugin's own terms: `aggregation`, and the average alone without it.
        const asks: unknown[] = [m.options?.aggregation ?? 'average'].flat()
        return { data: { samples: [{ values: Object.fromEntries(Object.entries({ average: 151.4, max: 172 }).filter(([k]) => asks.includes(k))) }] } }
      }
      if (m.methodName === 'readSamples') return { data: { samples: phone.vo2 } }
      if (m.methodName === 'share' && phone.shareFails) return { error: { message: phone.shareFails } }
      return { data: {} }
    }
    w.webkit = {
      messageHandlers: {
        bridge: {
          postMessage: (m: Message) => {
            if (!m.pluginId || m.pluginId === 'Console') return
            phone.calls.push({ plugin: m.pluginId, method: m.methodName ?? '', options: m.options ?? {} })
            const { data, error } = answer(m)
            const reply = () => {
              if (m.methodName === 'queryAggregated' && phone.heartWaits) return void setTimeout(reply, 50)
              ;(w.Capacitor as { fromNative(r: unknown): void }).fromNative({ callbackId: m.callbackId, pluginId: m.pluginId, methodName: m.methodName, success: !error, data, error })
            }
            setTimeout(reply, 0)
          },
        },
      },
    }
  })
  await page.addInitScript({ path: BRIDGE })
}

const phone = (page: Page) => page.evaluate(() => (window as unknown as { phone: Phone }).phone)
const setPhone = (page: Page, change: Partial<Phone>) => page.evaluate((c) => void Object.assign((window as unknown as { phone: Phone }).phone, c), change)
/** The alert iOS holds now, as an instant: the last schedule not cancelled since. */
async function pending(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    let held: number | null = null
    for (const c of (window as unknown as { phone: Phone }).phone.calls) {
      if (c.method === 'cancel') held = null
      if (c.method === 'schedule') held = Number((c.options.notifications as { schedule: { at: Date } }[])[0]?.schedule.at.getTime())
    }
    return held
  })
}

/** Session A, a load and a pain picked, one set logged. */
async function logASet(page: Page): Promise<void> {
  const card = page.getByRole('region', { name: 'Now' })
  const button = page.locator('[aria-label="Done bar"]').getByRole('button').last()
  await expect(button).toHaveText(/^(Pick a load first|Rate pain first|Done: set)/)
  if ((await button.textContent()) === 'Pick a load first') await card.getByRole('textbox', { name: 'Weight (lb)' }).fill('90')
  await expect(button).toHaveText(/^(Rate pain first|Done: set)/)
  if ((await button.textContent()) === 'Rate pain first') await card.getByRole('group', { name: 'Pain this exercise' }).getByRole('button', { name: '1', exact: true }).click()
  await expect(button).toHaveText(/^Done: set/)
  const label = (await button.textContent()) ?? ''
  await button.click()
  await expect(button).not.toHaveText(label)
}

const TUESDAY = '2026-11-03T09:00:00-05:00'

/** Shawn's move: a set logged in the web app, its export, and that file imported on the iPhone app's first screen. */
async function movedIn(page: Page): Promise<string[]> {
  const asked: string[] = []
  await page.clock.install({ time: new Date(TUESDAY) })
  await page.goto('/')
  await onboardAsShawn(page)
  await page.getByRole('button', { name: 'Start Session A' }).click()
  await logASet(page)
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'Export JSON' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: /^Save / }).click()
  const file = await readFile(await (await download).path())

  await asIphone(page)
  page.on('pageerror', (e) => asked.push(`error: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') asked.push(`error: ${m.text()}`)
  })
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) asked.push(r.url())
  })
  await page.goto(server.url)
  await page.locator('input[type="file"]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: file })
  await page.getByRole('button', { name: 'Yes, replace everything' }).click()
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  return asked
}

test('the web build ships nothing of Capacitor, and the iPhone build no service worker', async () => {
  const web = await readdir(at('../dist'), { recursive: true })
  for (const name of web.filter((n) => /\.(js|html)$/.test(n))) expect(await readFile(at(`../dist/${name}`), 'utf8'), name).not.toMatch(/capacitor/i)
  expect((await readdir(at('../dist-ios'))).filter((n) => /sw\.js|workbox|webmanifest/.test(n))).toEqual([])
})

/** A policy as directive -> sources, sorted. */
function directives(policy: string): Record<string, string[]> {
  return Object.fromEntries(
    policy
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name, sources.sort()]),
  )
}

test('the iPhone app’s own policy allows what the web app’s header allows, and no more', async () => {
  const vercel = JSON.parse(await readFile(at('../vercel.json'), 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }
  const header = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')?.value ?? ''
  // The build writes each quote in the attribute as an entity; the browser reads it back as a quote.
  const meta = (/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(await readFile(at('../dist-ios/index.html'), 'utf8'))?.[1] ?? '').replaceAll('&#39;', "'")
  expect(meta).not.toContain('&')
  // A meta tag can't say frame-ancestors; the app has no manifest or worker, and nothing to upgrade from.
  const HEADER_ONLY = ['frame-ancestors', 'upgrade-insecure-requests', 'manifest-src', 'worker-src']
  const web = Object.fromEntries(Object.entries(directives(header)).filter(([name]) => !HEADER_ONLY.includes(name)))
  // capacitor://localhost is the app's own address, named beside 'self' (vite.config.ts).
  const app = Object.fromEntries(Object.entries(directives(meta)).map(([name, sources]) => [name, sources.filter((s) => s !== 'capacitor://localhost')]))
  expect(app).toEqual(web)
})

test('the app’s code not starting says so in the app’s own words, with nothing about fetching or a connection', async ({ page }) => {
  await asIphone(page)
  await page.route(/\/assets\/App-[^/]+\.js$/, (route) => route.abort())
  await page.goto(server.url)
  await expect(page.getByRole('heading', { level: 1, name: 'The app did not load' })).toBeVisible()
  await expect(page.getByText('The app’s code did not start, so it has not opened. Everything already saved stays on this phone.')).toBeVisible()
  await expect(page.getByText(/fetched|needs a connection/)).toHaveCount(0)
})

test('a moved log runs the full engine without a server, and the rest alert follows the rest', async ({ page }) => {
  const asked = await movedIn(page)
  await page.getByRole('button', { name: /^(Resume|Continue) / }).click()
  // Moved mid-session with the rest still running: the alert is set on opening. The clock runs, so within a few seconds.
  const now = () => page.evaluate(() => Date.now())
  await expect.poll(() => pending(page)).not.toBeNull()

  const before = (await pending(page)) ?? 0
  await logASet(page)
  // The old alert goes before the new one is set, so wait for the new one.
  await expect.poll(async () => (await pending(page)) ?? 0).toBeGreaterThan(before)
  const first = await pending(page)
  const loggedAt = await now()
  expect(first).toBeGreaterThan(loggedAt)
  const notes = (await phone(page)).calls.filter((c) => c.method === 'schedule')
  expect(notes.at(-1)?.options.notifications).toMatchObject([{ id: 1, title: 'Rest is up', sound: 'default' }])
  // Asked once, not at every set.
  expect((await phone(page)).calls.filter((c) => c.method === 'requestPermissions')).toHaveLength(1)

  // The next set moves it; Skip takes it away; leaving the runner keeps it.
  await page.clock.fastForward(20_000)
  await logASet(page)
  await expect.poll(async () => (await pending(page)) ?? 0).toBeGreaterThanOrEqual((first ?? 0) + 20_000)
  await page.getByRole('button', { name: 'Skip rest' }).click()
  await expect.poll(() => pending(page)).toBeNull()

  // Skipped stays skipped when the runner is left and reopened during that rest.
  await page.evaluate(() => (window.location.hash = '#/'))
  await page.getByRole('button', { name: /^Resume / }).click()
  await expect(page.getByRole('region', { name: 'Now' })).toBeVisible()
  await expect(page.getByRole('timer')).toHaveCount(0)
  expect(await pending(page)).toBeNull()

  expect(asked).toEqual([])
})

test('ending the session mid-rest takes the alert away', async ({ page }) => {
  await movedIn(page)
  await page.getByRole('button', { name: /^(Resume|Continue) / }).click()
  await logASet(page)
  await expect.poll(() => pending(page)).not.toBeNull()
  await page.getByRole('button', { name: /^End/ }).first().click()
  await page.getByRole('region', { name: /^End/ }).getByRole('button', { name: /^End/ }).last().click()
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await expect.poll(() => pending(page)).toBeNull()
})

test('with the runner closed mid-rest, a new rest setting moves the alert and Reset takes it away', async ({ page }) => {
  await movedIn(page)
  await page.getByRole('button', { name: /^Resume / }).click()
  await logASet(page)
  await expect.poll(() => pending(page)).not.toBeNull()
  const before = (await pending(page)) ?? 0
  await page.evaluate(() => (window.location.hash = '#/settings'))
  await page.getByRole('region', { name: 'Rest timer' }).getByRole('button', { name: / up$/ }).click()
  await expect.poll(async () => (await pending(page)) ?? 0).toBeGreaterThan(before)
  await page.getByRole('button', { name: 'Reset all data' }).click()
  await page.getByRole('button', { name: 'Yes, erase everything' }).click()
  await expect(page.getByRole('heading', { name: 'Set up Knee Rebuild', level: 1 })).toBeVisible()
  await expect.poll(() => pending(page)).toBeNull()

  // Set up fresh, with no log from the web app: Today says how to get the engine, and never to go online.
  await onboardAsShawn(page)
  await expect(page.getByText(/^This app doesn’t hold your log from the web app yet/)).toBeVisible()
})

test('notifications refused: the timer still counts, and the runner says why there is no alert', async ({ page }) => {
  await movedIn(page)
  await setPhone(page, { answer: 'denied' })
  await page.getByRole('button', { name: /^(Resume|Continue) / }).click()
  await logASet(page)
  await expect(page.getByText('No alert with the phone locked: notifications are off for Knee in iPhone Settings.')).toBeVisible()
  await expect(page.getByRole('timer')).toBeVisible()
  expect((await phone(page)).calls.some((c) => c.method === 'schedule')).toBe(false)
})

test('Export goes through the share sheet, and a closed sheet is not an export', async ({ page }) => {
  await movedIn(page)
  await page.goto(`${server.url}/#/settings`)
  await expect(page.getByRole('region', { name: 'Account' })).toHaveCount(0)
  await setPhone(page, { shareFails: 'Share canceled' })
  await page.getByRole('button', { name: 'Export JSON' }).click()
  await page.getByRole('button', { name: 'Share the file' }).click()
  await expect(page.getByText(/^Not exported: the share sheet closed/)).toBeVisible()
  await setPhone(page, { shareFails: null })
  await page.getByRole('button', { name: 'Share the file' }).click()
  await expect(page.getByText(/went to the share sheet/)).toBeVisible()
  // The app's own line about the log, and not the web app's about what a browser has promised.
  const section = page.getByRole('region', { name: 'Export' })
  await expect(section).toContainText('Deleting the app deletes the log')
  await expect(section).not.toContainText('The browser')

  const { calls } = await phone(page)
  const written = calls.findLast((c) => c.method === 'writeFile')?.options
  expect(written).toMatchObject({ directory: 'CACHE', encoding: 'utf8' })
  // The file is the whole log: the set logged before the move is in it.
  expect(String(written?.data)).toContain('"loggedAt"')
  expect(calls.findLast((c) => c.method === 'share')?.options).toEqual({ files: [`file:///cache/${String(written?.path)}`] })

  // The full engine's Program screen edits; a tester's never does (M-U3).
  await page.goto(`${server.url}/#/program`)
  await expect(page.getByRole('button', { name: /^Edit/ }).first()).toBeVisible()

  await page.goto(`${server.url}/#/more`)
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import from Strava' })).toHaveCount(0)
})

test('with the app stopped on a row it can’t read, Export JSON on that screen goes through the share sheet too', async ({ page }) => {
  await movedIn(page)
  // The stored settings row as another build would have left it: every route stops on it, Settings and its Export among them.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('knee-rebuild')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('settings', 'readwrite')
          const store = tx.objectStore('settings')
          const get = store.get('settings')
          get.onsuccess = () => store.put({ ...get.result, restTimerSeconds: 'ninety' })
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
  )
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: /^(The app stopped|Storage could not be opened)$/ })).toBeVisible()

  const section = page.getByRole('region', { name: 'Export' })
  await section.getByRole('button', { name: 'Export JSON' }).click()
  // No download link: a web view has nowhere to download to. The share sheet is the one way out.
  await expect(section.getByRole('button', { name: 'Share the file' })).toBeVisible({ timeout: 10_000 })
  await expect(section.getByRole('link')).toHaveCount(0)
  await setPhone(page, { shareFails: 'The sheet could not open' })
  await section.getByRole('button', { name: 'Share the file' }).click()
  await expect(section.getByRole('alert').last()).toHaveText('The share sheet failed (The sheet could not open). Tap Share the file again.')
  await expect(section.getByRole('link')).toHaveCount(0)
  await setPhone(page, { shareFails: null })
  await section.getByRole('button', { name: 'Share the file' }).click()
  await expect(section.getByRole('status')).toContainText('went to the share sheet')

  const { calls } = await phone(page)
  const written = calls.findLast((c) => c.method === 'writeFile')?.options
  // The whole log, the unreadable row kept as it is.
  expect(String(written?.data)).toContain('"restTimerSeconds": "ninety"')
  expect(String(written?.data)).toContain('"loggedAt"')
  expect(calls.findLast((c) => c.method === 'share')?.options).toEqual({ files: [`file:///cache/${String(written?.path)}`] })
})

test('Apple Health: a run opens the logger filled in, saves once he rates it, and then reads as logged', async ({ page }) => {
  const asked = await movedIn(page)
  // 8 pm Monday in New York, already Tuesday in UTC.
  const run = { platformId: 'W1', workoutType: 'running', duration: 1800, totalDistance: 4989, startDate: '2026-11-03T01:00:00.000Z', endDate: '2026-11-03T01:31:00.000Z', sourceName: 'Apple Watch' }
  await setPhone(page, { workouts: [run, { ...run, platformId: 'W2', workoutType: 'walking' }] })
  await page.goto(`${server.url}/#/more`)
  await page.getByRole('button', { name: 'Import from Apple Health' }).click()
  await page.getByRole('button', { name: /^Check the last / }).click()
  await expect(page.getByText(/^Mon.*Nov 2 · .*3\.1/)).toBeVisible()
  await expect(page.getByText(/^1 other workout left out/)).toBeVisible()

  await page.getByRole('button', { name: 'Log it' }).click()
  await expect(page.getByRole('textbox', { name: /^Average/ })).toHaveValue('151')
  await expect(page.getByRole('textbox', { name: /^Max(imum)?\b/ }).first()).toHaveValue('172')
  const save = page.getByRole('button', { name: /first$/ })
  await expect(save).toBeDisabled()
  await page.getByRole('group', { name: /pain/i }).getByRole('button', { name: '1', exact: true }).click()
  await page.getByRole('group', { name: /effort|rpe/i }).getByRole('button', { name: '4', exact: true }).click()
  await page.getByRole('button', { name: /^Save/ }).click()
  await expect(page.getByRole('button', { name: 'Log another run' })).toBeVisible()

  await page.evaluate(() => (window.location.hash = '#/health'))
  await page.getByRole('button', { name: /^Check the last / }).click()
  await expect(page.getByText(/Looks already logged/)).toBeVisible()

  const asks = (await phone(page)).calls.filter((c) => c.method === 'requestAuthorization').map((c) => c.options)
  expect(asks).toEqual([{ read: ['workouts', 'distance', 'heartRate'], write: [] }, { read: ['workouts', 'distance', 'heartRate'], write: [] }])
  const heart = (await phone(page)).calls.find((c) => c.method === 'queryAggregated')?.options
  expect(heart).toMatchObject({ startDate: run.startDate, endDate: run.endDate })
  expect(asked).toEqual([])
})

test('Apple Health: leaving while a run’s heart rate is read hands nothing to the logger', async ({ page }) => {
  await movedIn(page)
  await setPhone(page, { heartWaits: true, workouts: [{ platformId: 'W1', workoutType: 'running', duration: 1800, totalDistance: 4989, startDate: '2026-11-03T01:00:00.000Z', endDate: '2026-11-03T01:31:00.000Z' }] })
  await page.evaluate(() => (window.location.hash = '#/health'))
  await page.getByRole('button', { name: /^Check the last / }).click()
  await page.getByRole('button', { name: 'Log it' }).click()
  await expect.poll(async () => (await phone(page)).calls.some((c) => c.method === 'queryAggregated')).toBe(true)
  await page.getByRole('navigation').getByRole('button', { name: 'Week' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /week/i })).toBeVisible()
  await setPhone(page, { heartWaits: false })
  await page.clock.runFor(500)
  await expect(page.getByRole('heading', { level: 1, name: /week/i })).toBeVisible()
  await page.evaluate(() => (window.location.hash = '#/run'))
  // Heart rate sits under More details, which names what is filled in: nothing is, and the field is empty.
  await page.getByRole('button', { name: 'More details: heart rate, Strava link, note' }).click()
  await expect(page.getByRole('textbox', { name: /^Average/ })).toHaveValue('')
})

test('Apple Health: the newest VO2 max is kept for its own day; an empty Health says where to look', async ({ page }) => {
  await movedIn(page)
  await page.goto(`${server.url}/#/progress`)
  const section = page.getByRole('region', { name: 'VO2 max' })
  await section.getByRole('button', { name: 'Check Apple Health' }).click()
  await expect(section.getByRole('status')).toContainText('Privacy & Security, Health, Knee')
  await setPhone(page, { vo2: [{ value: 44.3, startDate: '2026-11-01T15:00:00.000Z' }] })
  await section.getByRole('button', { name: 'Check Apple Health' }).click()
  await section.getByRole('button', { name: 'Keep 44' }).click()
  await expect(section.getByRole('status')).toHaveText('Apple Health has 44, from Nov 1: already here.')
  await expect(section.getByText('44 — Nov 1')).toBeVisible()
})
