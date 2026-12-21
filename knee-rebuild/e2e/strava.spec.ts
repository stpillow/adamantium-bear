import { expect, test, type Page, type Route } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * Import from Strava, on the built app (the hardening pass). `vite preview` has no functions, so
 * /api/strava is answered here the way api/strava.ts answers. These pin what the unit tests can't:
 * that the screen's words are status messages a screen reader hears, that "Connected to Strava."
 * never outlives the connection or a reload, that a connection revoked elsewhere brings the Connect
 * button back, that one unreadable row doesn't lose the list, and that a failure is said in plain
 * words with one period.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
let errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    // Chromium logs every failed or refused fetch; here those are answers the screen reads, not faults.
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`)
  })
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const isApi = (action: string) => (url: URL) => url.pathname === '/api/strava' && url.searchParams.get('action') === action
const status = (page: Page, connected: boolean) => page.route(isApi('status'), (route) => json(route, { configured: true, connected }))
const statusMessage = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const connect = (page: Page) => page.getByRole('link', { name: 'Connect with Strava' })
const check = (page: Page) => page.getByRole('button', { name: /Check Strava for the last/ })

async function onboard(page: Page): Promise<void> {
  await page.goto('/')
  await onboardAsShawn(page)
}

test('back from Strava’s consent page: Connected is said once as a status message, a Check says what it found, and Disconnect ends both', async ({ page }) => {
  await status(page, true)
  await onboard(page)
  await page.goto('/#/strava?result=connected')
  await expect(statusMessage(page, 'Connected to Strava.')).toBeVisible()
  // Read once: the address no longer carries the result, so a reload or a resumed app can't replay it.
  await expect(page).toHaveURL(/#\/strava$/)

  // One good run, and one row Strava would never send: the run is listed, the other is left out and said.
  const run = { id: 4242, name: 'Morning Run', sport_type: 'Run', distance: 5000, moving_time: 1633, start_date_local: '2026-11-03T06:30:00Z' }
  await page.route(isApi('activities'), (route) => json(route, { activities: [run, { id: 4243, name: 'No day', sport_type: 'Run', distance: 1, moving_time: 1 }] }))
  await check(page).click()
  await expect(statusMessage(page, '1 activity found.')).toBeVisible()
  await expect(statusMessage(page, '1 activity could not be read and was left out.')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Morning Run' }).getByRole('button', { name: 'Log it' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'View on Strava' })).toHaveAttribute('href', 'https://www.strava.com/activities/4242')
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.route(isApi('disconnect'), (route) => json(route, { connected: false, revoked: true }))
  await page.getByRole('button', { name: 'Disconnect Strava' }).click()
  await expect(statusMessage(page, 'Disconnected: this app can no longer read your Strava.')).toBeVisible()
  await expect(page.getByText('Connected to Strava.')).toHaveCount(0)
  await expect(connect(page)).toBeVisible()

  // A reload, and even the old address, no longer say Connected while this phone isn't.
  await page.unroute(isApi('status'))
  await status(page, false)
  await page.reload()
  await expect(connect(page)).toBeVisible()
  await expect(page.getByText('Connected to Strava.')).toHaveCount(0)
  await page.goto('/#/strava?result=connected')
  await expect(connect(page)).toBeVisible()
  await expect(page.getByText('Connected to Strava.')).toHaveCount(0)
})

test('a connection revoked somewhere else: the Check says so and the Connect button is back, with no second request', async ({ page }) => {
  await status(page, true)
  let statusCalls = 0
  page.on('request', (r) => {
    if (isApi('status')(new URL(r.url()))) statusCalls++
  })
  await onboard(page)
  await page.goto('/#/strava')
  await expect(check(page)).toBeVisible()
  const asked = statusCalls
  await page.route(isApi('activities'), (route) => json(route, { error: 'Strava no longer accepts this connection; connect again.', connected: false }, 401))
  await check(page).click()
  await expect(statusMessage(page, 'Strava no longer accepts this connection; connect again.')).toBeVisible()
  await expect(connect(page)).toBeVisible()
  await expect(check(page)).toHaveCount(0)
  expect(statusCalls).toBe(asked)
})

test('a Check that fails is said in plain words with one period, and the screen comes back', async ({ page }) => {
  await status(page, true)
  await onboard(page)
  await page.goto('/#/strava')

  await page.route(isApi('activities'), (route) => route.abort('failed'))
  await check(page).click()
  await expect(page.getByRole('alert')).toHaveText('Strava could not be read. This phone couldn’t reach the app’s server. Check the connection and try again.')
  await expect(check(page)).toBeEnabled()

  await page.unroute(isApi('activities'))
  await page.route(isApi('activities'), (route) => json(route, { error: 'Strava answered 500.' }, 502))
  await check(page).click()
  await expect(page.getByRole('alert')).toHaveText('Strava could not be read. Strava answered 500.')

  // A platform error page instead of the function's JSON.
  await page.unroute(isApi('activities'))
  await page.route(isApi('activities'), (route) => route.fulfill({ status: 504, contentType: 'text/html', body: '<html>Gateway Timeout</html>' }))
  await check(page).click()
  await expect(page.getByRole('alert')).toHaveText('Strava could not be read. The import didn’t answer properly (504). Try again in a minute.')
  await expect(page.getByRole('button', { name: 'Disconnect Strava' })).toBeEnabled()
})
