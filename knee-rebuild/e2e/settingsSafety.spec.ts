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
