import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * First run's answers over a reload or a cold start (the installed app opens at `/`): kept until
 * Start, and let go with Reset, which must ask the side again.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const KEY = 'knee-rebuild:first-run'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
})

const next = (page: Page, button: string) => page.getByRole('button', { name: button }).click()
const legPress = (page: Page) => page.getByRole('switch', { name: /^45° leg press/ })

/** Left knee, a 50 lb rack, and the 45° leg press marked on What it has. */
async function toWhatItHas(page: Page): Promise<void> {
  await page.goto('/')
  await next(page, 'Set up this phone')
  await page.getByRole('radio', { name: /^Left knee/ }).click()
  await next(page, 'Next: start date')
  await next(page, 'Next: home gym')
  await page.getByRole('radiogroup', { name: 'Heaviest dumbbell' }).getByRole('radio', { name: /50 lb$/ }).click()
  await next(page, 'Next: what it has')
  await legPress(page).click()
  await expect(legPress(page)).toHaveAttribute('aria-checked', 'true')
}

test('a reload in the middle keeps the answers', async ({ page }) => {
  await toWhatItHas(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'What it has', level: 1 })).toBeVisible()
  await expect(legPress(page)).toHaveAttribute('aria-checked', 'true')
  await next(page, 'Next: time zone')
  await next(page, 'Next: check it')
  await expect(page.getByText('Injured: the left knee.')).toBeVisible()
  await expect(page.getByText(/dumbbells to 50 lb/)).toBeVisible()
})

test('opened again from the icon, setup goes on where it stopped', async ({ page }) => {
  await toWhatItHas(page)
  await page.goto('about:blank')
  await page.goto('/')
  await next(page, 'Go on from step 4 of 6: What it has')
  await expect(page.getByRole('heading', { name: 'What it has', level: 1 })).toBeVisible()
  await expect(legPress(page)).toHaveAttribute('aria-checked', 'true')
})

test('nothing is left after Start', async ({ page }) => {
  await page.goto('/')
  await onboardAsShawn(page)
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull()
})

test('Reset asks the side again', async ({ page }) => {
  await page.goto('/')
  await onboardAsShawn(page)
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'Reset all data' }).click()
  await page.getByRole('button', { name: 'Yes, erase everything' }).click()
  await expect(page.getByRole('heading', { name: 'Set up Knee Rebuild', level: 1 })).toBeVisible()
  await page.reload()
  await next(page, 'Set up this phone')
  await expect(page.getByRole('radio', { name: /^Right knee/ })).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByRole('radio', { name: /^Left knee/ })).toHaveAttribute('aria-checked', 'false')
})
