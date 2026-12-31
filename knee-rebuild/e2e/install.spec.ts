import { expect, test, type Page } from './fixtures.ts'

/*
 * The iPhone browser's "Home screen first" on the first setup screen. Chromium doesn't define
 * `navigator.standalone` (as desktop and Android don't), so iOS is stood in for by defining it.
 */

const block = (page: Page) => page.getByRole('region', { name: 'Home screen first' })
const setUp = (page: Page) => page.getByRole('button', { name: 'Set up this phone' })

async function asIos(page: Page, standalone: boolean): Promise<void> {
  await page.addInitScript((value) => Object.defineProperty(navigator, 'standalone', { value, configurable: true }), standalone)
}

test('in an iPhone browser the first screen says to add the icon first, and setup is not blocked', async ({ page }) => {
  await asIos(page, false)
  await page.goto('/')
  await expect(block(page)).toBeVisible()
  await expect(setUp(page)).toBeEnabled()
  await setUp(page).click()
  await expect(page.getByRole('heading', { name: 'Injured side', level: 1 })).toBeVisible()
  await expect(block(page)).toHaveCount(0)
})

test('opened from the icon, nothing new shows', async ({ page }) => {
  await asIos(page, true)
  await page.goto('/')
  await expect(setUp(page)).toBeVisible()
  await expect(block(page)).toHaveCount(0)
})

test('a browser that doesn’t say (Android, desktop) shows nothing new', async ({ page }) => {
  await page.goto('/')
  await expect(setUp(page)).toBeVisible()
  await expect(block(page)).toHaveCount(0)
})
