import { expect, test, type Locator } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * Today's order on the phone: the session and its Start button come before everything secondary,
 * Pause progression is still on Today under the session, and before the program there is no dead
 * Start button.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

async function box(locator: Locator) {
  const found = await locator.boundingBox()
  if (!found) throw new Error('not on screen')
  return found
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
})

test('Start is above the tab bar without scrolling, and the secondary controls are below the session', async ({ page }) => {
  await onboardAsShawn(page)
  const session = page.getByRole('region', { name: 'Scheduled session' })
  const start = page.getByRole('button', { name: 'Start Session A' })
  const tabs = page.getByRole('navigation', { name: 'Sections' })
  await expect(start).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))

  const startBox = await box(start)
  expect(startBox.y + startBox.height).toBeLessThanOrEqual((await box(tabs)).y)
  const sessionBox = await box(session)
  expect((await box(page.getByRole('button', { name: 'Pause progression' }))).y).toBeGreaterThan(sessionBox.y + sessionBox.height - 1)
  expect((await box(page.getByRole('button', { name: 'See the session' }).first())).y).toBeGreaterThan(startBox.y)
})

test('Pause progression works in place below the session, and the period is named at the top', async ({ page }) => {
  await onboardAsShawn(page)
  // With a lift open today, declaring a period also says what it does to it.
  await page.getByRole('button', { name: 'Start Session A' }).click()
  await expect(page).toHaveURL(/#\/session\//)
  await page.goto('/')

  const down = page.getByRole('region', { name: 'Down period' })
  await down.getByRole('button', { name: 'Pause progression' }).click()
  await expect(down.getByText('Days', { exact: true })).toBeVisible()
  await down.getByRole('button', { name: /^Pause progression for \d+ days$/ }).click()
  await expect(down.getByRole('status')).toContainText('open today, now plans its remaining exercises with progression paused')
  const badge = page.getByRole('region', { name: 'Phase and week' }).getByText('Down period', { exact: true })
  await expect(badge).toBeVisible()

  await page.reload()
  await expect(badge).toBeVisible()
})

test('before the start date there is no dead Start button, and Settings is a tap away', async ({ page }) => {
  await onboardAsShawn(page, { start: '2026-11-09' })
  await expect(page.getByText('Nothing is scheduled before then.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
})
