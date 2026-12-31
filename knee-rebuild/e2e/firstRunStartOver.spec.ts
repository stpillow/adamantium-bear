import { expect, test } from './fixtures.ts'

/*
 * First run's "Starting over clears the marks" confirm closes when the choice that raised it is
 * taken back, so it never sits under a list start that changes nothing.
 */

test('the start-over confirm closes when the list start it began from is tapped again', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-03T09:00:00-05:00') })
  await page.goto('/')
  await page.getByRole('button', { name: 'Set up this phone' }).click()
  await page.getByRole('radio', { name: /^Right knee/ }).click()
  await page.getByRole('button', { name: 'Next: start date' }).click()
  await page.getByRole('button', { name: 'Next: home gym' }).click()
  await page.getByRole('radiogroup', { name: 'Heaviest dumbbell' }).getByRole('radio', { name: /None$/ }).click()
  await page.getByRole('button', { name: 'Next: what it has' }).click()
  // A mark of his own, so starting over has something to clear.
  await page.getByRole('switch', { name: /^45° leg press/ }).click()
  await page.getByRole('button', { name: 'Next: time zone' }).click()
  await page.getByRole('button', { name: 'Next: check it' }).click()
  await page.getByRole('button', { name: 'Change' }).nth(2).click()

  const confirm = page.getByRole('group', { name: 'Start over?' })
  await page.getByRole('radio', { name: /^Start empty/ }).click()
  await expect(confirm).toBeVisible()
  await page.getByRole('radio', { name: /^Start from Planet Fitness’s list/ }).click()
  await expect(confirm).toHaveCount(0)
  await expect(page.getByRole('radio', { name: /^Start from Planet Fitness’s list/ })).toHaveAttribute('aria-checked', 'true')
})
