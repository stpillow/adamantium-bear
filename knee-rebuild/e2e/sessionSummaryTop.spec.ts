import { expect, test, type Locator, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * After Finish session the Summary opens at its top: the Finish panel is scrolled down to its button,
 * and the line saying how the session ended must not be left above the screen. A later correction
 * re-renders the Summary and leaves the scroll where it is.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

/** The bar's label once no write is in flight: enabled, or disabled only because it waits on a tap. */
async function settled(button: Locator): Promise<string> {
  let label = ''
  await expect(async () => {
    label = (await button.textContent())?.trim() ?? ''
    expect(label === 'Pick a load first' || label === 'Rate pain first' || (await button.isEnabled())).toBe(true)
  }).toPass({ timeout: 10_000 })
  return label
}

/** Every step the run order offers, any load and pain 1, until the bar offers Finish. */
async function logWholeSession(page: Page): Promise<void> {
  const card = page.getByRole('region', { name: 'Now' })
  const bar = page.locator('[aria-label="Done bar"]')
  const button = bar.getByRole('button').last()
  const line = bar.locator('p').last()
  for (let guard = 0; guard < 80; guard++) {
    const label = await settled(button)
    if (label === 'Finish session') return
    // Its load is picked from the rack, not typed: run it as the machine, as the smoke test does.
    if ((await card.getByRole('heading', { level: 2 }).textContent())?.trim() === 'Dumbbell bench press') {
      await card.getByRole('button', { name: 'Swap', exact: true }).click()
      await card.getByRole('button', { name: /^Chest press machine/ }).click()
      await expect(card.getByRole('heading', { level: 2 })).toHaveText('Chest press machine')
      continue
    }
    if (label === 'Rate pain first') {
      await card.getByRole('group', { name: 'Pain this exercise' }).getByRole('button', { name: '1', exact: true }).click()
      await expect(button).not.toHaveText(label)
      continue
    }
    if (label === 'Pick a load first') {
      await card.getByRole('textbox', { name: 'Weight (lb)' }).fill('50')
      await expect(button).not.toHaveText(label)
      continue
    }
    const before = (await line.textContent()) ?? ''
    await button.click()
    await expect(line).not.toHaveText(before)
  }
  throw new Error('the session never offered Finish')
}

test('the Summary opens at its first line after Finish, and a correction leaves the scroll alone', async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)
  await page.getByRole('button', { name: 'Start Session A' }).click()
  await logWholeSession(page)
  await page.locator('[aria-label="Done bar"]').getByRole('button').last().click()
  const finish = page.getByRole('region', { name: 'Finish session' })
  await finish.getByRole('group', { name: 'Max pain during the session' }).getByRole('button', { name: '1', exact: true }).click()
  await finish.getByRole('button', { name: 'Finish session' }).click()

  const summary = page.getByRole('region', { name: 'Summary' })
  const first = summary.getByText('Finished · max pain 1.')
  await expect(first).toBeVisible()
  await expect(first).toBeInViewport({ ratio: 1 })

  // Saving effort and minutes re-renders the Summary; the page stays where the tap was.
  const add = summary.getByRole('button', { name: 'Add effort and minutes' })
  await add.scrollIntoViewIfNeeded()
  await add.click()
  const save = summary.getByRole('button', { name: 'Save effort and minutes' })
  await summary.getByRole('group', { name: 'Whole session (RPE)' }).getByRole('button').first().click()
  await save.scrollIntoViewIfNeeded()
  await save.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  const scrolled = await page.evaluate(() => window.scrollY)
  expect(scrolled).toBeGreaterThan(0)
  await save.click()
  await expect(save).toHaveCount(0)
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
})
