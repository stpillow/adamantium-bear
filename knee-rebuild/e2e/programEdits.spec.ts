import { expect, test, type Locator, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/* The Program screen's edits on the built app: what can be taken back, and what survives leaving. */

/** Tuesday of week 1: Phase 1, as a fresh phone starts. */
const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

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
  await viaMore(page)
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

/** To Program the way Shawn goes: More, then its button, so Back stays inside the app. */
async function viaMore(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Program', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Program', level: 1 })).toBeVisible()
  await expect(page.getByText('Opening storage…')).toHaveCount(0)
}

const addedToA = (page: Page): Locator => page.getByRole('region', { name: 'Session A, exercises you added' })

test('Remove on an added exercise says so, and Put it back restores it with its own sets', async ({ page }) => {
  const added = addedToA(page)
  await added.getByRole('button', { name: 'Add an exercise' }).click()
  await added.getByRole('combobox').selectOption({ label: 'Dumbbell curl' })
  await added.getByRole('button', { name: 'Sets up' }).click()
  await added.getByRole('button', { name: 'Add to Session A' }).click()
  const row = added.getByRole('listitem').filter({ hasText: 'Dumbbell curl' })
  await expect(row).toContainText('4 ×')

  await added.getByRole('button', { name: 'Remove Dumbbell curl, added exercise 1' }).click()
  const words = added.getByText('Removed Dumbbell curl from Session A.')
  const putBack = added.getByRole('button', { name: 'Put it back' })
  await expect(words).toBeInViewport()
  await expect(putBack).toBeInViewport()

  await viaMore(page)
  await expect(words).toBeVisible()
  await putBack.click()
  await expect(putBack).toHaveCount(0)
  await expect(row).toContainText('4 ×')
})
