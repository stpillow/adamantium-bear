import { expect, test, type Locator, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/* Where you train and the gym editor on the built app: the ways back from an archive. */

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

/** To Where you train the way Shawn goes: More, then its button. No reload. */
async function viaMore(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Where you train', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Where you train', level: 1 })).toBeVisible()
}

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

async function archive(page: Page, name: string): Promise<void> {
  await listed(page, name).getByRole('button', { name: 'Archive' }).click()
  await listed(page, name).getByRole('button', { name: `Yes, archive ${name}` }).click()
  await expect(listed(page, name)).toHaveCount(0)
}

test('Undo right after archiving the active gym lists it and makes it active again', async ({ page }) => {
  await addGym(page, 'Hotel gym')
  await listed(page, 'Hotel gym').getByRole('button', { name: 'Use here' }).click()
  await expect(listed(page, 'Hotel gym').getByText('✓ Active')).toBeVisible()
  await archive(page, 'Hotel gym')
  const undo = page.getByRole('button', { name: 'Undo archiving Hotel gym' })
  await expect(undo).toBeInViewport()
  await undo.click()
  await expect(listed(page, 'Hotel gym').getByText('✓ Active')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Hotel gym is back on the list and is the active gym again.')
})

test('an archived gym can be brought back after leaving the screen', async ({ page }) => {
  await addGym(page, 'Hotel gym')
  await archive(page, 'Hotel gym')
  await viaMore(page)
  await page.getByRole('button', { name: 'Show 1 archived gym' }).click()
  await page.getByRole('button', { name: 'Bring back Hotel gym' }).click()
  await expect(listed(page, 'Hotel gym')).toBeVisible()
  await expect(listed(page, 'Planet Fitness').getByText('✓ Active')).toBeVisible()
  await expect(page.getByRole('button', { name: /archived gym/ })).toHaveCount(0)
})

test('a name taken meanwhile is refused in words, and renaming then bringing back works', async ({ page }) => {
  await addGym(page, 'Hotel gym')
  await archive(page, 'Hotel gym')
  await addGym(page, 'Hotel gym')
  await page.getByRole('button', { name: 'Show 1 archived gym' }).click()
  await page.getByRole('button', { name: 'Bring back Hotel gym' }).click()
  await expect(archivedGym(page, 'Hotel gym').getByRole('alert')).toHaveText('A gym on the list is already called Hotel gym. Change this one’s name, then bring it back.')
  await archivedGym(page, 'Hotel gym').getByRole('button', { name: 'Edit' }).click()
  const name = page.getByLabel('What you call it on Today')
  await name.fill('Hotel gym old')
  await name.press('Enter')
  await page.getByRole('button', { name: 'Bring back Hotel gym old' }).click()
  await expect(page.getByText('Hotel gym old is back on the list, with its equipment as it was.')).toBeVisible()
  await page.getByRole('button', { name: 'Back to Where you train' }).click()
  await expect(listed(page, 'Hotel gym')).toBeVisible()
  await expect(listed(page, 'Hotel gym old')).toBeVisible()
})

test('a gym renamed and left by the back gesture keeps the new name', async ({ page }) => {
  await addGym(page, 'Hotel gym')
  await listed(page, 'Hotel gym').getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('What you call it on Today').fill('Airport hotel')
  await page.goBack()
  await expect(listed(page, 'Airport hotel')).toBeVisible()
})
