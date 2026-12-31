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
