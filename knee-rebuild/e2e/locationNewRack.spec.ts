import { expect, test } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * New location asks for the rack the way first run does: nothing is picked to start with, and Add is
 * refused in words until there is an answer. None is an answer.
 */

test('a new location is refused until its dumbbells are answered, and None is an answer', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-03T09:00:00-05:00') })
  await page.goto('/')
  await onboardAsShawn(page)
  await page.goto('/#/location/new')

  const rack = page.getByRole('radiogroup', { name: 'Heaviest dumbbell' })
  await expect(rack.getByRole('radio', { checked: true })).toHaveCount(0)
  await page.getByLabel('What you will call it on Today').fill('Hotel gym')
  await page.getByRole('button', { name: 'Add Hotel gym' }).click()
  await expect(page.getByRole('alert')).toHaveText('Pick the heaviest dumbbell this gym has, or None.')
  await expect(page.getByRole('heading', { name: 'New location', level: 1 })).toBeVisible()

  await rack.getByRole('radio', { name: /None$/ }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: 'Add Hotel gym' }).click()
  await expect(page.getByRole('heading', { name: 'Hotel gym', level: 1 })).toBeVisible()
})
