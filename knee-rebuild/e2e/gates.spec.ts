import { expect, test } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * The Gates screen on the built app: a value typed on a gate test and not saved survives leaving
 * the screen and a reload on the same day.
 */

/** Tuesday of week 1: Phase 1, as a fresh phone starts. */
const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const KEPT = 'Kept from earlier today, not saved yet.'

let errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)
  await page.goto('/#/gates')
  await expect(page.getByRole('heading', { name: 'Gates', level: 1 })).toBeVisible()
  await expect(page.getByText('Opening storage…')).toHaveCount(0)
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

test('a gate test value typed but not saved is there after leaving Gates and after a reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Enter right · injured, starting at 5 lb' }).click()
  const field = page.getByRole('textbox', { name: /Right · injured/ })
  // Entering focuses the field, which empties it behind the value as a placeholder; leaving it shows the value.
  await field.blur()
  await expect(field).toHaveValue('5')

  const nav = page.getByRole('navigation', { name: 'Sections' })
  await nav.getByRole('button', { name: 'Today' }).click()
  await expect(page.getByRole('heading', { name: 'Gates', level: 1 })).toHaveCount(0)
  await nav.getByRole('button', { name: 'Gates' }).click()
  await expect(field).toHaveValue('5')
  await expect(page.getByText(KEPT)).toBeVisible()

  await page.reload()
  await expect(field).toHaveValue('5')
  await expect(page.getByText(KEPT)).toBeVisible()
})
