import { expect, test } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * Today asks for this morning's check before the session: the block sits above the session, Start
 * stays tappable either way, and once the check is saved it says done.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

test('Today asks for this morning’s check above the session, and says done once it is saved', async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)

  const check = page.getByRole('region', { name: 'This morning’s check' })
  const session = page.getByRole('region', { name: 'Scheduled session' })
  await expect(check).toBeVisible()
  const checkBox = await check.boundingBox()
  const sessionBox = await session.boundingBox()
  expect(checkBox && sessionBox && checkBox.y < sessionBox.y).toBe(true)
  await expect(page.getByRole('button', { name: 'Start Session A' })).toBeEnabled()

  await check.getByRole('button', { name: 'Do this morning’s check' }).click()
  await expect(page.getByRole('heading', { name: 'Morning check', level: 1 })).toBeVisible()
  await page.getByRole('switch', { name: /Stiffness gone within 30 minutes/ }).click()
  await page.getByRole('button', { name: 'Save check' }).click()
  await expect(page.getByText(/^Saved\./)).toBeVisible()

  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click()
  await expect(check).toContainText('✓ Done for today.')
  await expect(page.getByRole('button', { name: 'Do this morning’s check' })).toHaveCount(0)
})
