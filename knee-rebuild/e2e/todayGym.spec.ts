import { expect, test } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * Today has two gym controls, the line under the date and "Where are you training?" above Start.
 * A pick in either one is the gym all of Today names, and stays so after a reload.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

test('a gym picked in either control is the one the top line, the radios and Start name', async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)

  const top = page.getByRole('region', { name: 'Where you train' })
  const radios = page.getByRole('radiogroup', { name: 'Where you are training' })
  const tabs = page.getByRole('navigation', { name: 'Sections' })

  await top.getByRole('button', { name: 'Change' }).click()
  await top.getByRole('link', { name: 'New location' }).click()
  await page.getByLabel('What you will call it on Today').fill('Marriott')
  await page.getByRole('radiogroup', { name: 'Heaviest dumbbell' }).getByRole('radio', { name: /None$/ }).click()
  await page.getByRole('button', { name: 'Add Marriott' }).click()
  await expect(page.getByRole('heading', { name: 'Marriott', level: 1 })).toBeVisible()
  await tabs.getByRole('button', { name: 'Today' }).click()

  await top.getByRole('button', { name: 'Change' }).click()
  await top.getByRole('button', { name: /^Marriott/ }).click()
  await expect(radios.getByRole('radio', { name: /Marriott/ })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Start Session A at Marriott' })).toBeVisible()

  await radios.getByRole('radio', { name: /Planet Fitness/ }).click()
  await expect(top).toContainText('At Planet Fitness')
  await expect(page.getByRole('button', { name: 'Start Session A at Planet Fitness' })).toBeVisible()

  await page.reload()
  await expect(top).toContainText('At Planet Fitness')
  await expect(radios.getByRole('radio', { name: /Planet Fitness/ })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Start Session A at Planet Fitness' })).toBeVisible()
})
