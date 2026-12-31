import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * The log can leave the phone from the screen where the app stopped (hardening rob-2). A settings
 * row this build can't read stops every route, Settings included, and Settings held the only Export:
 * the screen promised "Everything already saved stays on this phone" with no way to reach it. Now
 * that screen offers Export JSON itself, the same file Settings writes, with the unreadable row
 * named and kept in the file as stored.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

/** Changes the stored settings row in place, straight in IndexedDB, the way another build would have left it. */
async function patchSettingsRow(page: Page, patch: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    (fields) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('knee-rebuild')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('settings', 'readwrite')
          const store = tx.objectStore('settings')
          const get = store.get('settings')
          get.onsuccess = () => store.put({ ...get.result, ...fields })
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    patch,
  )
}

test('with the app stopped on a settings row it can’t read, Export JSON on that screen saves the whole log, the bad row named and kept', async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)
  await patchSettingsRow(page, { restTimerSeconds: 'ninety' })

  // Every route is behind the same row, Settings among them: no screen but the stopped one, and no tab bar.
  for (const hash of ['#/settings', '#/today']) {
    await page.goto(`/${hash}`)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: /^(The app stopped|Storage could not be opened)$/ })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0)
  }

  const section = page.getByRole('region', { name: 'Export' })
  await section.getByRole('button', { name: 'Export JSON' }).click()
  await expect(section.getByRole('alert')).toContainText('One row on this phone no longer read as the app stores them. The file keeps them as they are')
  await expect(section.getByRole('alert')).toContainText('The settings (')

  const download = page.waitForEvent('download')
  const link = section.getByRole('link', { name: 'Save knee-rebuild-2026-11-03.json' })
  expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  await link.click()
  const file = JSON.parse(await readFile(await (await download).path(), 'utf8')) as { app?: string; settings: Record<string, unknown>; locations: unknown[] }
  // The file is the whole phone: the row as stored, unreadable value and all, and the tables beside it.
  expect(file.settings.restTimerSeconds).toBe('ninety')
  expect(file.settings.injuredSide).toBe('right')
  expect(file.locations).toHaveLength(1)
  await expect(section.getByRole('status')).toHaveText('knee-rebuild-2026-11-03.json is saving to Downloads. Keep a copy off this phone: in Files on iCloud Drive, or on a Mac.')

  // Nothing was written by the export: the row is as it was, and the app is still stopped on it.
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: /^(The app stopped|Storage could not be opened)$/ })).toBeVisible()
})
