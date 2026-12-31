import { expect, test, type Page } from './fixtures.ts'

/*
 * Change on first run's summary: one tap back to it, no stray step left in history, and What it has
 * asked again when the list was rebuilt.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const DONE = 'Done: back to the check'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
})

const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()

async function toReady(page: Page): Promise<void> {
  await page.goto('/')
  await tap(page, 'Set up this phone')
  await page.getByRole('radio', { name: /^Right knee/ }).click()
  await tap(page, 'Next: start date')
  await tap(page, 'Next: home gym')
  await page.getByRole('radiogroup', { name: 'Heaviest dumbbell' }).getByRole('radio', { name: /None$/ }).click()
  await tap(page, 'Next: what it has')
  await tap(page, 'Next: time zone')
  await tap(page, 'Next: check it')
  await heading(page, 'Ready')
}

/** Ready's Change on the nth line: side, start, gym, equipment, time. */
const change = (page: Page, nth: number) => page.getByRole('button', { name: 'Change' }).nth(nth).click()

test('Change, edit, Done returns to Ready, and the back gesture goes on to Time zone', async ({ page }) => {
  await toReady(page)
  await change(page, 0)
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(0)
  await page.getByRole('radio', { name: /^Left knee/ }).click()
  await tap(page, DONE)
  await heading(page, 'Ready')
  await expect(page.getByText('Injured: the left knee.')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/#\/welcome\/time$/)
})

test('a step opened by Change keeps its way back over a reload', async ({ page }) => {
  await toReady(page)
  await change(page, 2)
  await page.reload()
  await tap(page, DONE)
  await heading(page, 'Ready')
})

test('a changed list start shows What it has again before Ready', async ({ page }) => {
  await toReady(page)
  await change(page, 2)
  await page.getByRole('radio', { name: /^Start empty/ }).click()
  await tap(page, 'Next: what it has')
  await heading(page, 'What it has')
  await tap(page, 'Next: time zone')
  await tap(page, 'Next: check it')
  await expect(page.getByText(/Home gym: Home gym, 0 items/)).toBeVisible()
})
