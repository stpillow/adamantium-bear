import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'
import { serveDist, type StaticServer } from './staticServer.ts'

/*
 * A deploy reaching an app that stays open (hardening rob-3, rob-7), on the built app served the way
 * a static host serves it (e2e/staticServer.ts), so sw.js can change between two checks as a deploy
 * changes it. The browser looks for a new worker on a page load only, and the app navigates by hash:
 * these pin that an open app looks again when it comes back to the front and about hourly, that it
 * only ever offers (the page is never reloaded unasked), and that it does not look while the session
 * runner is on screen. The clock is Playwright's, so an hour passes when the test says so.
 */

const DIST = fileURLToPath(new URL('../dist', import.meta.url))
const VERCEL_JSON = fileURLToPath(new URL('../vercel.json', import.meta.url))
const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const AN_HOUR_ON = '2026-11-03T10:01:00-05:00'

let server: StaticServer | null = null

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
})

test.afterEach(async () => {
  await server?.close().catch(() => undefined)
  server = null
})

type Marked = { keptPage?: boolean }

/** Set up through first run, then reloaded so the installed worker controls the page; marked, so a reload would show. */
async function controlled(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/`)
  await onboardAsShawn(page)
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    const worker = registration.active
    if (worker && worker.state !== 'activated') await new Promise((resolve) => worker.addEventListener('statechange', resolve))
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  // The browser's own look for a new worker, which follows a page load, is over before any deploy is
  // staged: what finds the deploy below is then the app's check, not the load's.
  await page.waitForTimeout(3_000)
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()))
  await mark(page)
}

const mark = (page: Page) =>
  page.evaluate(() => {
    ;(window as unknown as Marked).keptPage = true
  })
const stillThisPage = (page: Page) => page.evaluate(() => (window as unknown as Marked).keptPage === true)
const waiting = (page: Page) => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => (r?.waiting ?? null) !== null))
const prompt = (page: Page) => page.getByRole('status').filter({ hasText: 'A new version is ready.' })
/** The app comes back to the front: what iOS fires when the installed app is brought forward. */
const comeForward = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')))
const deploy = () => server?.setServiceWorkerSuffix('\n// the next deploy\n')

test('an app left open finds a deploy when it comes back to the front, an hour after its last check, and only offers it', async ({ page }) => {
  server = await serveDist(DIST, VERCEL_JSON)
  await controlled(page, server.url)
  deploy()

  // Minutes after launch: the last check is recent, so coming forward asks nothing.
  await comeForward(page)
  await page.waitForTimeout(2_000)
  expect(await waiting(page)).toBe(false)
  await expect(prompt(page)).toHaveCount(0)

  // An hour on (the clock alone moves; no timer fires), the app comes forward: it looks, and finds the deploy.
  await page.clock.setSystemTime(new Date(AN_HOUR_ON))
  await comeForward(page)
  await expect(prompt(page)).toBeVisible()
  await expect(prompt(page)).toContainText('It will not reload on its own.')
  expect(await waiting(page)).toBe(true)

  // Offered, never taken: seconds on, the same page is here and the new worker still waits.
  await page.waitForTimeout(3_000)
  expect(await stillThisPage(page)).toBe(true)
  expect(await waiting(page)).toBe(true)
})

test('an app that stays in front finds a deploy on its hourly check, without a page load or a tap', async ({ page }) => {
  server = await serveDist(DIST, VERCEL_JSON)
  await controlled(page, server.url)
  deploy()

  await page.clock.fastForward('01:05:00')
  await expect(prompt(page)).toBeVisible()
  expect(await waiting(page)).toBe(true)
  expect(await stillThisPage(page)).toBe(true)
})

test('nothing is looked for while the session runner is on screen; the check happens once it is left', async ({ page }) => {
  server = await serveDist(DIST, VERCEL_JSON)
  await controlled(page, server.url)
  deploy()

  // The runner's route: the prompt is a banner at the top, and must not move the page mid-set.
  await page.evaluate(() => {
    window.location.hash = '#/session/2026-11-03-A'
  })
  await page.clock.fastForward('01:05:00')
  await comeForward(page)
  await page.waitForTimeout(3_000)
  expect(await waiting(page)).toBe(false)
  await expect(prompt(page)).toHaveCount(0)

  await page.evaluate(() => {
    window.location.hash = '#/today'
  })
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  // The next tick of the timer, five minutes on.
  await page.clock.fastForward('06:00')
  await expect(prompt(page)).toBeVisible()
  expect(await stillThisPage(page)).toBe(true)
})

test('a version found just before a session starts waits out the runner: its prompt shows once the runner is left', async ({ page }) => {
  server = await serveDist(DIST, VERCEL_JSON)
  await controlled(page, server.url)
  deploy()
  await page.clock.fastForward('01:05:00')
  await expect(prompt(page)).toBeVisible()

  // Start is tapped with the new version already waiting (or arriving): on the runner the banner is held.
  await page.evaluate(() => {
    window.location.hash = '#/session/2026-11-03-A'
  })
  await expect(prompt(page)).toHaveCount(0)
  expect(await waiting(page)).toBe(true)

  await page.evaluate(() => {
    window.location.hash = '#/today'
  })
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await expect(prompt(page)).toBeVisible()
  expect(await stillThisPage(page)).toBe(true)
})

test('Reload now in one window reloads that window only; another open window keeps its page until its own button is tapped', async ({ page, context }) => {
  server = await serveDist(DIST, VERCEL_JSON)
  await controlled(page, server.url)
  // A second window on the same app: a desktop browser, or Safari beside the page it opened.
  const other = await context.newPage()
  await other.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await other.goto(`${server.url}/`)
  await expect(other.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await other.waitForTimeout(3_000)
  await other.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()))
  await mark(other)

  deploy()
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()))
  await expect(prompt(page)).toBeVisible()
  await expect(prompt(other)).toBeVisible()

  // Reload now, in the first window: it asked, so it reloads.
  const reloaded = page.waitForEvent('load')
  await prompt(page).getByRole('button', { name: 'Reload now' }).click()
  await reloaded
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  expect(await stillThisPage(page)).toBe(false)
  await expect(prompt(page)).toHaveCount(0)

  // The other window did not ask: "It will not reload on its own" holds there too.
  await other.waitForTimeout(3_000)
  expect(await stillThisPage(other)).toBe(true)
  await expect(prompt(other)).toBeVisible()

  // Its own button still works: the new worker is already in charge, so this is a plain reload.
  const otherReloaded = other.waitForEvent('load')
  await prompt(other).getByRole('button', { name: 'Reload now' }).click()
  await otherReloaded
  await expect(other.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  expect(await stillThisPage(other)).toBe(false)
  await expect(prompt(other)).toHaveCount(0)
})
