import { expect, test, type Locator, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/* Bringing back an archived gym while its name field is still being typed in, on the built app. */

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
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Where you train', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Where you train', level: 1 })).toBeVisible()
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

async function addGym(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'New location' }).click()
  await page.getByLabel('What you will call it on Today').fill(name)
  await page.getByRole('radiogroup', { name: 'Heaviest dumbbell' }).getByRole('radio', { name: /None$/ }).click()
  await page.getByRole('button', { name: `Add ${name}` }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Back to Where you train' }).click()
  await expect(page.getByRole('heading', { name: 'Where you train', level: 1 })).toBeVisible()
}

const listed = (page: Page, name: string): Locator => page.getByRole('list', { name: 'Gyms', exact: true }).getByRole('listitem', { name, exact: true })
const archivedGym = (page: Page, name: string): Locator => page.getByRole('list', { name: 'Archived gyms' }).getByRole('listitem', { name, exact: true })

test('renaming an archived gym and tapping Bring back straight away, with no Enter, checks the new name', async ({ page }) => {
  await addGym(page, 'Hotel gym')
  await listed(page, 'Hotel gym').getByRole('button', { name: 'Archive' }).click()
  await listed(page, 'Hotel gym').getByRole('button', { name: 'Yes, archive Hotel gym' }).click()
  await expect(listed(page, 'Hotel gym')).toHaveCount(0)
  await addGym(page, 'Hotel gym')
  await page.getByRole('button', { name: 'Show 1 archived gym' }).click()
  await archivedGym(page, 'Hotel gym').getByRole('button', { name: 'Edit' }).click()

  await page.getByLabel('What you call it on Today').fill('Hotel gym old')
  // The tap blurs the field, which starts the rename, and clicks before the screen has the new name.
  await page.getByRole('button', { name: /^Bring back/ }).tap()

  await expect(page.getByRole('status').filter({ hasText: 'back on the list' })).toHaveText('Hotel gym old is back on the list, with its equipment as it was.')
  await expect(page.getByRole('alert')).toHaveCount(0)
})
