import { expect, test, type Locator, type Page } from './fixtures.ts'

/*
 * What the page shows when the app's own code does not arrive (hardening rob-1). The build is two
 * chunks fetched one after the other: the entry (/assets/index-*.js) and the app (/assets/App-*.js).
 * A weak connection can lose either, and a static host's rewrite answers a chunk a deploy removed
 * with index.html. None of these may leave a blank navy screen with no words and no way on: an
 * installed app has no browser reload button.
 */

const ENTRY_CHUNK = /\/assets\/index-[^/]+\.js$/
const APP_CHUNK = /\/assets\/App-[^/]+\.js$/
const STATIC_LINE = 'The app has not loaded. Everything saved stays on this phone.'

async function tapTargetTall(target: Locator): Promise<void> {
  const box = await target.boundingBox()
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
}

async function appDidNotLoad(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'The app did not load' })).toBeVisible()
  await expect(page.getByText('Everything already saved stays on this phone.')).toBeVisible()
  // The static screen is gone: one screen says it, not two.
  await expect(page.getByText(STATIC_LINE)).toHaveCount(0)
  const reload = page.getByRole('button', { name: 'Reload' })
  await tapTargetTall(reload)
  // Reload is the way on: with the chunk reachable again, the app opens.
  await page.unroute(APP_CHUNK)
  await reload.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Set up Knee Rebuild' })).toBeVisible()
}

test('the app chunk failing to arrive shows a sentence and Reload, and Reload opens the app', async ({ page }) => {
  await page.route(APP_CHUNK, (route) => route.abort('failed'))
  await page.goto('/')
  await appDidNotLoad(page)
})

test('the app chunk answered with the page itself, as a rewrite answers a chunk a deploy removed, shows the same', async ({ page }) => {
  await page.route(APP_CHUNK, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Knee Rebuild</title>' }))
  await page.goto('/')
  await appDidNotLoad(page)
})

test('with no script at all, the page itself says it is opening, then that it has not loaded, with a Reload link', async ({ page }) => {
  await page.route(ENTRY_CHUNK, (route) => route.abort('failed'))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Knee Rebuild' })).toBeVisible()
  await expect(page.getByText('Opening…', { exact: true })).toBeVisible()
  // Not at once: a load that is only slow is not told it failed.
  await expect(page.getByText(STATIC_LINE)).toBeHidden()
  await expect(page.getByText(STATIC_LINE)).toBeVisible()
  const reload = page.getByRole('link', { name: 'Reload' })
  await expect(reload).toHaveAttribute('href', '/')
  await tapTargetTall(reload)
  await page.unroute(ENTRY_CHUNK)
  await reload.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Set up Knee Rebuild' })).toBeVisible()
})

test('a load that works never shows the line, however long the app stays open', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Set up Knee Rebuild' })).toBeVisible()
  await expect(page.getByText(STATIC_LINE)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Reload' })).toHaveCount(0)
  // Past the static screen's four seconds.
  await page.waitForTimeout(5_000)
  await expect(page.getByText(STATIC_LINE)).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1, name: 'The app did not load' })).toHaveCount(0)
})
