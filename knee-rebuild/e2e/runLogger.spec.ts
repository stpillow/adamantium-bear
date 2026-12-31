import { expect, test, type Locator, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/* The run logger on the built app: a saved run is corrected, a half-filled form is kept, Save stays in reach. */

/** A scheduled run day (Run: easy) in week 1. */
const WEDNESDAY_WEEK_1 = '2026-11-04T18:00:00-05:00'

let errors: string[] = []
test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  await page.clock.install({ time: new Date(WEDNESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)
  await page.goto('/#/run')
  await expect(page.getByRole('heading', { name: 'Log a run', level: 1 })).toBeVisible()
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

const effort = (page: Page, n: number): Locator => page.getByRole('group', { name: 'Effort (RPE)' }).getByRole('button', { name: String(n), exact: true })
const pain = (page: Page, n: number): Locator => page.getByRole('group', { name: 'Max pain during the run' }).getByRole('button', { name: String(n), exact: true })
const weekRows = (page: Page): Locator => page.getByRole('region', { name: 'This week’s runs' }).getByRole('listitem')

async function logRun(page: Page): Promise<void> {
  await effort(page, 3).click()
  await pain(page, 2).click()
  await page.getByRole('button', { name: 'Save run', exact: true }).click()
  await expect(weekRows(page)).toHaveCount(1)
}

test('a saved run is corrected in place', async ({ page }) => {
  await logRun(page)
  await page.getByRole('button', { name: /^Edit Run/ }).click()
  await expect(page.getByRole('heading', { name: 'Edit a run', level: 1 })).toBeVisible()
  await pain(page, 4).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(weekRows(page)).toHaveCount(1)
  await expect(weekRows(page)).toContainText('max pain 4')

  await page.reload()
  await page.goto('/#/run')
  await expect(weekRows(page)).toHaveCount(1)
  await expect(weekRows(page)).toContainText('max pain 4')
})

test('a stray tab tap and a reload keep the run form', async ({ page }) => {
  await effort(page, 4).click()
  await pain(page, 2).click()
  const tabs = page.getByRole('navigation', { name: 'Sections' })
  await tabs.getByRole('button', { name: 'Week' }).or(tabs.getByRole('link', { name: 'Week' })).click()
  await expect(page.getByRole('heading', { name: 'Week', level: 1 })).toBeVisible()
  await tabs.getByRole('button', { name: 'More' }).or(tabs.getByRole('link', { name: 'More' })).click()
  await page.getByRole('button', { name: 'Log a run' }).click()

  const restored = page.getByText('This is the run you were filling in, for today. It isn’t saved yet.')
  await expect(page.getByText('Effort (RPE): 4')).toBeVisible()
  await expect(restored).toBeVisible()
  await page.reload()
  await expect(page.getByText('Effort (RPE): 4')).toBeVisible()
  await expect(restored).toBeVisible()

  await page.getByRole('button', { name: 'Save run', exact: true }).click()
  await expect(weekRows(page)).toHaveCount(1)
  await page.goto('/#/week')
  await page.goto('/#/run')
  await expect(page.getByText('Effort (RPE): not rated')).toBeVisible()
  await expect(restored).toHaveCount(0)
})

test('today’s run is two ratings and Save', async ({ page }) => {
  const save = page.getByRole('group', { name: 'Save bar' }).getByRole('button')
  await expect(save).toBeInViewport()
  await expect(save).toHaveText('Rate max pain and effort first')
  await effort(page, 3).click()
  await pain(page, 1).click()
  await expect(save).toBeInViewport()
  await expect(save).toBeEnabled()
  await save.click()
  await expect(weekRows(page)).toHaveCount(1)
})

test('More details opens itself for a bad link', async ({ page }) => {
  await page.getByRole('button', { name: /^More details/ }).click()
  await page.getByPlaceholder('https://www.strava.com/activities/…').fill('nonsense')
  await page.getByRole('button', { name: 'Hide more details' }).click()
  await expect(page.getByPlaceholder('https://www.strava.com/activities/…')).toBeVisible()
  await expect(page.getByText(/That Strava link was refused/)).toBeVisible()
})

test('a Strava activity for a run already logged is added to it, not logged twice', async ({ page }) => {
  await logRun(page)
  await page.evaluate(() => {
    window.sessionStorage.setItem(
      'knee-rebuild:strava-draft',
      JSON.stringify({ date: '2026-11-04', type: 'easy', miles: 3.1, minutes: 29, rpe: 4, avgHr: null, maxHr: null, stravaUrl: 'https://www.strava.com/activities/123', notes: 'Morning Run' }),
    )
  })
  await page.goto('/#/week')
  await page.goto('/#/run')
  const already = page.getByRole('region', { name: 'Already logged' })
  await already.getByRole('button', { name: /^Add this Strava activity to / }).click()
  await expect(page.getByText('Max pain during the run: 2')).toBeVisible()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(weekRows(page)).toHaveCount(1)
})

test('a run saved with no time offers to add it', async ({ page }) => {
  await logRun(page)
  await page.getByRole('button', { name: 'Add the time' }).click()
  await page.getByRole('textbox', { name: 'Minutes' }).fill('30')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(weekRows(page)).toContainText('30 minutes')
  await expect(page.getByText(/no time/)).toHaveCount(0)
})

test('a missed run is logged from Week', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2026-11-05T09:00:00-05:00'))
  await page.goto('/#/week')
  await page.reload()
  await page.getByRole('button', { name: 'Log this run, Wednesday Nov 4' }).click()
  await expect(page.getByText(/^Wednesday, November 4 · /)).toBeVisible()
  await effort(page, 3).click()
  await pain(page, 1).click()
  await page.getByRole('button', { name: 'Save run for Wednesday Nov 4' }).click()
  await expect(weekRows(page)).toHaveCount(1)
  await page.goto('/#/week')
  const wednesday = page.getByRole('region', { name: 'Days' }).getByRole('listitem').filter({ hasText: 'Wednesday Nov 4' })
  await expect(wednesday).toContainText('Done')
  await expect(page.getByRole('button', { name: 'Correct the run, Wednesday Nov 4' })).toBeVisible()
})
