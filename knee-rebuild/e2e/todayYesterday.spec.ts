import { expect, test } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * A scheduled session with nothing logged is named on the next day's Today, with a way to it,
 * instead of reading as if nothing was scheduled.
 */

const WEDNESDAY_WEEK_1 = '2026-11-04T09:00:00-05:00'

test('Yesterday names a session with nothing logged and leads to its late log', async ({ page }) => {
  await page.clock.install({ time: new Date(WEDNESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)

  const yesterday = page.getByRole('region', { name: 'Yesterday' })
  await expect(yesterday).toContainText('Session A was scheduled yesterday; nothing is logged for it.')
  await yesterday.getByRole('button', { name: 'See the session' }).click()
  await expect(page).toHaveURL(/#\/preview\/2026-11-03$/)
  await expect(page.getByRole('button', { name: 'Log this session after the fact' })).toBeVisible()
})
