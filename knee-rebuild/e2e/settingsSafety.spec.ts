import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * What Settings and the end of a session say before something is changed or could be lost, on the
 * built app.
 */

/** Tuesday of week 1, as the smoke test starts. */
const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

let errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

type Exported = Record<string, unknown> & { settings: Record<string, unknown> }

/** This phone's own file, read the way Shawn saves it: Export JSON, then the download link. */
async function exported(page: Page): Promise<Exported> {
  await page.getByRole('button', { name: 'Export JSON' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: /^Save knee-rebuild-/ }).click()
  return JSON.parse(await readFile(await (await download).path(), 'utf8')) as Exported
}

async function openSettings(page: Page): Promise<void> {
  await page.goto('/')
  await onboardAsShawn(page)
  await page.goto('/#/settings')
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  await expect(page.getByText('Opening storage…')).toHaveCount(0)
}

async function choose(page: Page, file: Exported): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({ name: 'changed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
}

/** This phone's file, changed, then imported over it. */
async function importChanged(page: Page, change: (file: Exported) => void): Promise<void> {
  const file = await exported(page)
  change(file)
  await choose(page, file)
  await page.getByRole('button', { name: 'Yes, replace everything' }).click()
  await expect(page.getByText(/^Imported /)).toBeVisible()
}

/** One finished session on Monday of week 1 with one set, in a file said to be written the day before. */
function withOneSession(file: Exported): void {
  file.exportedAt = '2026-11-01T12:00:00.000Z'
  file.workouts = [
    { id: '2026-11-02-p1-a', date: '2026-11-02', templateId: 'p1-a', phase: 1, week: 1, isDeload: false, startedAt: '2026-11-02T22:00:00.000Z', finishedAt: '2026-11-02T23:00:00.000Z', maxPainDuring: 1, status: 'finished' },
  ]
  file.setLogs = [
    { id: '2026-11-02-p1-a:p1a-1:both:1', workoutId: '2026-11-02-p1-a', slotId: 'p1a-1', exerciseId: 'leg-press', setNumber: 1, side: 'both', load: 90, loadUnit: 'lb', reps: 12, rpe: 7, painDuring: 1, stopped: false, loggedAt: '2026-11-02T22:10:00.000Z' },
  ]
}

test('a finished session offers an export until one is made', async ({ page }) => {
  await openSettings(page)
  await importChanged(page, withOneSession)

  await page.goto('/#/session/2026-11-02-p1-a')
  const summary = page.getByRole('region', { name: 'Summary' })
  await expect(summary).toContainText('This session is only on this phone. Last export: 2 days ago.')
  await summary.getByRole('button', { name: 'Export a backup' }).click()

  const region = page.getByRole('region', { name: 'Export', exact: true })
  await expect(region).toBeInViewport()
  await exported(page)
  await expect(region.getByText('Last export: today.')).toBeVisible()

  await page.goto('/#/session/2026-11-02-p1-a')
  await expect(page.getByRole('region', { name: 'Summary' })).toBeVisible()
  await expect(page.getByText('This session is only on this phone.')).toHaveCount(0)
})

const knee = (page: Page, side: 'Left' | 'Right') => page.getByRole('radio', { name: new RegExp(`^${side} knee`) })
const sideQuestion = (page: Page) => page.getByRole('group', { name: 'Change the injured side?' })

test('with nothing logged the injured side saves on one tap', async ({ page }) => {
  await openSettings(page)
  await knee(page, 'Left').click()
  await expect(knee(page, 'Left')).toHaveAttribute('aria-checked', 'true')
  await expect(sideQuestion(page)).toHaveCount(0)
})

test('once a set is logged the injured side asks first', async ({ page }) => {
  await openSettings(page)
  await importChanged(page, withOneSession)

  await knee(page, 'Left').click()
  await expect(sideQuestion(page)).toBeVisible()
  await expect(knee(page, 'Right')).toHaveAttribute('aria-checked', 'true')
  await sideQuestion(page).getByRole('button', { name: 'Keep the right knee' }).click()
  await expect(sideQuestion(page)).toHaveCount(0)
  await expect(knee(page, 'Right')).toHaveAttribute('aria-checked', 'true')

  await knee(page, 'Left').click()
  await sideQuestion(page).getByRole('button', { name: 'Yes, the left knee is injured' }).click()
  await expect(knee(page, 'Left')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('region', { name: 'Injured side' }).getByText('Saved', { exact: false }).first()).toBeVisible()
  await page.reload()
  await expect(knee(page, 'Left')).toHaveAttribute('aria-checked', 'true')
})

test('a new start date says what it changes before it saves', async ({ page }) => {
  await openSettings(page)
  const field = page.getByLabel('Week 1 starts on a Monday')
  const preview = page.getByRole('group', { name: 'What this date changes' })
  await field.fill('2026-11-09')
  await expect(preview).toHaveText('With Monday Nov 9 as the start, week 1 would be 6 days away; today is in week 1 now.')

  await page.reload()
  await expect(field).toHaveValue('2026-11-02')
  await field.fill('2026-11-09')
  await page.getByRole('button', { name: 'Save start date' }).click()
  await expect(page.getByText('Week 1 starts Monday Nov 9, in 6 days.')).toBeVisible()
})

test('the reset confirm says what is at stake', async ({ page }) => {
  await openSettings(page)
  await importChanged(page, withOneSession)
  const reset = page.getByRole('region', { name: 'Reset' })

  await reset.getByRole('button', { name: 'Reset all data' }).click()
  await expect(reset).toContainText('This phone holds 1 set')
  await expect(reset).toContainText('What was logged since then isn’t in that file.')
  await reset.getByRole('button', { name: 'Export first' }).click()
  await expect(page.getByRole('region', { name: 'Export', exact: true })).toBeInViewport()
  await exported(page)

  await expect(reset.getByRole('button', { name: 'Export first' })).toHaveCount(0)
  await expect(reset).toContainText('Last export: today.')
  await reset.getByRole('button', { name: 'Yes, erase everything' }).click()
  await expect(page.getByText('Everything on this phone was erased. The setup questions come next.')).toBeVisible()
})

test('the import confirm names the newest day it would lose', async ({ page }) => {
  await openSettings(page)
  const fresh = await exported(page)
  await importChanged(page, withOneSession)

  await choose(page, fresh)
  const region = page.getByRole('region', { name: 'Import' })
  await expect(region).toContainText('It would erase 1 session and 1 set on this phone that the file doesn’t have. The newest is from Monday Nov 2.')
  await expect(region).toContainText('There is no undo. To keep a copy of these, tap Export JSON in the section above first.')
  await region.getByRole('button', { name: 'Keep what’s here' }).click()

  await page.goto('/#/session/2026-11-02-p1-a')
  await expect(page.getByRole('region', { name: 'Summary' })).toBeVisible()
})

test('an import closes the reset confirm, so it never states what the phone no longer holds', async ({ page }) => {
  await openSettings(page)
  const reset = page.getByRole('region', { name: 'Reset' })
  await reset.getByRole('button', { name: 'Reset all data' }).click()
  await expect(reset).toContainText('This phone holds 0 sets')

  await importChanged(page, withOneSession)
  await expect(reset.getByRole('button', { name: 'Yes, erase everything' })).toHaveCount(0)

  await reset.getByRole('button', { name: 'Reset all data' }).click()
  await expect(reset).toContainText('This phone holds 1 set')
})

/** A file with the left knee stored and nothing logged. */
function leftKneeNothingLogged(file: Exported): void {
  file.settings.injuredSide = 'left'
  file.workouts = []
  file.setLogs = []
}

test('the injured side question does not come back after an import answered it', async ({ page }) => {
  await openSettings(page)
  await importChanged(page, withOneSession)
  await knee(page, 'Left').click()
  await expect(sideQuestion(page)).toBeVisible()

  await importChanged(page, leftKneeNothingLogged)
  await expect(sideQuestion(page)).toHaveCount(0)
  await knee(page, 'Right').click()
  await expect(knee(page, 'Right')).toHaveAttribute('aria-checked', 'true')
  await expect(sideQuestion(page)).toHaveCount(0)
})

test('a second import does not reopen an injured side question the first one answered', async ({ page }) => {
  await openSettings(page)
  await importChanged(page, withOneSession)
  await knee(page, 'Left').click()
  await expect(sideQuestion(page)).toBeVisible()

  await importChanged(page, leftKneeNothingLogged)
  await expect(sideQuestion(page)).toHaveCount(0)
  await importChanged(page, (file) => {
    file.settings.injuredSide = 'right'
  })
  await expect(knee(page, 'Right')).toHaveAttribute('aria-checked', 'true')
  await expect(sideQuestion(page)).toHaveCount(0)
})
