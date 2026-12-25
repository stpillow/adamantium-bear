import { MOVE_LIVE } from '../src/rules/host.ts'
import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * The old address (M-D1; PROGRAM-QUESTIONS 238, 239). The built app is served as if from
 * https://knee-rebuild.vercel.app: every request to that host is answered from the local preview
 * (the page's own `location.hostname` is what the notice reads), the account check falls through
 * to fixtures.ts's answer, and no other `/api` call leaves this machine. The service worker is
 * blocked: this spec is about the page, not the shell's cache (e2e/pwa.spec.ts has that).
 *
 * The notice is built in only once the move is live (`MOVE_LIVE`, PROGRAM-QUESTIONS 240), so this spec
 * checks the build it is given: while the switch is off, that the old address shows nothing; once it
 * is on, the notice itself. The half that doesn't match the build is reported as skipped, with why.
 */

const OLD = 'https://knee-rebuild.vercel.app'
const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

test.use({ serviceWorkers: 'block' })
/** What src/App.tsx logs when the worker can't register. */
const NO_WORKER = 'The service worker did not register, so the app is not kept for offline use:'

let errors: string[] = []

test.beforeEach(async ({ page, context, baseURL }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    // Blocking the worker (above) is this spec's own doing, and the app says so once in the console (M-H1): that line is expected here, any other error is not.
    if (m.type() === 'error' && !m.text().startsWith(NO_WORKER)) errors.push(`console: ${m.text()}`)
  })
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  // Registered after the fixture's own route, so it runs first; the account check falls back to it.
  await context.route(`${OLD}/**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/auth' && url.searchParams.get('action') === 'me') return route.fallback()
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, body: '' })
    return route.fulfill({ response: await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` }) })
  })
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

const notice = (page: Page) => page.getByRole('complementary', { name: 'New address' })

test.describe('while the move is off', () => {
  test.skip(MOVE_LIVE, 'MOVE_LIVE is on: the notice tests below cover this build')

  test('the old address shows no notice, before and after setup', async ({ page }) => {
    await page.goto(`${OLD}/`)
    await expect(page.getByRole('heading', { name: 'Set up Knee Rebuild', level: 1 })).toBeVisible()
    await expect(notice(page)).toHaveCount(0)
    await onboardAsShawn(page)
    await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
    await expect(notice(page)).toHaveCount(0)
  })
})

test.describe('once the move is live', () => {
  test.skip(!MOVE_LIVE, 'MOVE_LIVE is off until knee.shawnpillow.com answers (PROGRAM-QUESTIONS 240)')

  test('a fresh phone on the old address is sent to set up on the new one, with nothing to export', async ({ page }) => {
    await page.goto(`${OLD}/`)
    await expect(page.getByRole('heading', { name: 'Set up Knee Rebuild', level: 1 })).toBeVisible()
    await expect(notice(page)).toContainText('Knee Rebuild has moved to knee.shawnpillow.com. Set it up there instead')
    await expect(notice(page).getByRole('button', { name: 'Export JSON' })).toHaveCount(0)
    await expect(notice(page).getByRole('link', { name: 'Open knee.shawnpillow.com' })).toHaveAttribute('href', 'https://knee.shawnpillow.com')
  })

  test('a set-up phone on the old address gets the steps and the way to Export, and nothing above logging', async ({ page }) => {
    await page.goto(`${OLD}/`)
    await onboardAsShawn(page)

    await expect(notice(page)).toContainText('Your log stays at this address until you carry it across.')
    await notice(page).getByText('How to move').click()
    await expect(notice(page).getByRole('listitem')).toHaveText([
      'After your last session here, Export JSON from this icon and save the file to Files.',
      'Open knee.shawnpillow.com in Safari, then Share, Add to Home Screen.',
      'Open the new icon and import the file on its first screen.',
      'Check that Today, Week and Progress in the new app show your last session from here.',
      'From then on, log only in the new app. Delete this icon only after that check: deleting it deletes the log it holds.',
    ])

    // Export JSON opens Settings at its Export section, as Today's export line does.
    await notice(page).getByRole('button', { name: 'Export JSON' }).click()
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
    const exportHere = page.getByRole('main').getByRole('button', { name: 'Export JSON' })
    await expect(exportHere).toBeInViewport()

    // On Settings already, from its top, the notice's Export JSON still lands at the Export section.
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(exportHere).not.toBeInViewport()
    await notice(page).getByRole('button', { name: 'Export JSON' }).click()
    await expect(exportHere).toBeInViewport()

    // Never above logging: the morning check, the run logger, a session in progress.
    for (const [hash, title] of [
      ['#/morning', 'Morning check'],
      ['#/run', 'Log a run'],
    ] as const) {
      await page.goto(`${OLD}/${hash}`)
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
      await expect(notice(page)).toHaveCount(0)
    }
    await page.goto(`${OLD}/#/today`)
    await expect(notice(page)).toBeVisible()
    await page.getByRole('button', { name: 'Start Session A' }).click()
    await expect(page.getByRole('heading', { name: 'Session A', level: 1 })).toBeVisible()
    await expect(notice(page)).toHaveCount(0)
  })
})

test('the new address, and every other host, shows no notice either way', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Set up Knee Rebuild', level: 1 })).toBeVisible()
  await expect(notice(page)).toHaveCount(0)
  await onboardAsShawn(page)
  await expect(notice(page)).toHaveCount(0)
})
