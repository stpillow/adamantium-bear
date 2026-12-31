import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'
import { answerFine } from './morning.ts'

/*
 * The morning check, on the built app: nothing is answered for him, and what he answers is what saves.
 */

/** Wednesday of week 1. */
const WEDNESDAY_WEEK_1 = '2026-11-04T07:00:00-05:00'

let errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  await page.clock.install({ time: new Date(WEDNESDAY_WEEK_1) })
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

async function openCheck(page: Page): Promise<void> {
  await page.goto('/')
  await onboardAsShawn(page)
  await page.goto('/#/morning')
  await expect(page.getByRole('heading', { name: 'Morning check', level: 1 })).toBeVisible()
}

test('nothing saves until the four knee questions are answered', async ({ page }) => {
  await openCheck(page)
  await expect(page.getByRole('button', { name: 'Answer the knee questions first' })).toBeDisabled()
  await answerFine(page)
  await expect(page.getByRole('button', { name: 'Save check' })).toBeEnabled()
  await page.getByRole('button', { name: 'Save check' }).click()
  await expect(page.getByRole('region', { name: 'Reading' })).toContainText('Clean')
})

test('the result opens at its top', async ({ page }) => {
  await openCheck(page)
  // A short screen, so the result is taller than it.
  await page.setViewportSize({ width: 390, height: 500 })
  await answerFine(page)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.getByRole('button', { name: 'Save check' }).click()
  await expect(page.getByRole('region', { name: 'Reading' })).toBeInViewport()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.getByRole('button', { name: 'Change this check' }).click()
  await expect(page.getByRole('radio', { name: /Yes, or none$/ })).toBeChecked()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

const FLAG = /^Numbness or tingling below the knee/

/** Saves a check with a red flag ticked, then opens Today, which the stop has taken over. */
async function saveFlagged(page: Page): Promise<void> {
  await openCheck(page)
  await answerFine(page)
  await page.getByRole('switch', { name: FLAG }).click()
  await page.getByRole('button', { name: 'Save and stop: 1 red flag' }).click()
  await expect(page.getByRole('region', { name: 'Red flag' })).toContainText('Stop. Call the ortho or PT.')
  await page.getByRole('button', { name: 'Today', exact: true }).first().click()
}

const stopHeading = (page: Page) => page.getByRole('heading', { name: 'Stop. Call the ortho or PT.' })

test('a wrong tap can be cleared the same day, in two taps, with a note', async ({ page }) => {
  await saveFlagged(page)
  await expect(stopHeading(page)).toBeVisible()
  await page.getByRole('button', { name: 'This morning’s check' }).click()
  await page.getByRole('switch', { name: FLAG }).click()
  await page.getByRole('button', { name: 'Save check' }).click()
  const wrong = page.getByRole('region', { name: 'Wrong tap?' })
  await wrong.getByRole('button', { name: 'It was a wrong tap' }).click()
  await wrong.getByRole('button', { name: 'Yes, clear the stop' }).click()
  await expect(page.getByText('The stop is cleared. A note is kept that it was a wrong tap.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Red flag' })).toHaveCount(0)

  await page.goto('/#/')
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await expect(page.getByText('Phase 1 · Week 1')).toBeVisible()
  await expect(stopHeading(page)).toHaveCount(0)
  await page.goto('/#/settings')
  await expect(page.getByRole('region', { name: 'Red flag' })).toContainText('Ticked by mistake on this morning’s check')
})

test('a real flag holds: the next day offers no way back but Settings', async ({ page }) => {
  await saveFlagged(page)
  await page.clock.setSystemTime(new Date('2026-11-05T07:00:00-05:00'))
  await page.goto('/#/morning')
  await page.reload()
  await answerFine(page)
  await page.getByRole('button', { name: 'Save check' }).click()
  await expect(page.getByRole('region', { name: 'Red flag' })).toContainText('Stop. Call the ortho or PT.')
  await expect(page.getByRole('region', { name: 'Wrong tap?' })).toHaveCount(0)
  await page.goto('/#/')
  await expect(stopHeading(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'This morning’s check' })).toHaveCount(0)
})

test('Save is in reach from the top, above the tab bar, and covers no field at the bottom', async ({ page }) => {
  await openCheck(page)
  const save = page.getByRole('group', { name: 'Save' })
  const tabs = page.getByRole('navigation', { name: 'Sections' })
  const box = async (l: ReturnType<Page['getByRole']>) => {
    const b = await l.boundingBox()
    if (!b) throw new Error('not on screen')
    return b
  }
  const inReach = async () => {
    const button = save.getByRole('button')
    await expect(button).toBeInViewport()
    const b = await box(button)
    expect(b.y + b.height).toBeLessThanOrEqual((await box(tabs)).y)
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await inReach()
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await inReach()
  const note = await box(page.getByRole('textbox', { name: /^Optional/ }))
  expect(note.y + note.height).toBeLessThanOrEqual((await box(save)).y)

  await page.evaluate(() => window.scrollTo(0, 0))
  await answerFine(page)
  await page.evaluate(() => window.scrollTo(0, 0))
  await save.getByRole('button', { name: 'Save check' }).click()
  await expect(page.getByRole('region', { name: 'Reading' })).toContainText('Clean')
})

test('an unsaved check survives leaving the screen and a reload, and saving clears it', async ({ page }) => {
  await openCheck(page)
  const swelling = page.getByRole('radiogroup', { name: /^Visible swelling/ }).getByRole('radio', { name: /Yes$/ })
  const note = page.getByRole('textbox', { name: /^Optional/ })
  const back = page.getByText('Your unsaved answers are back. Nothing is saved until you tap Save.')
  await swelling.click()
  await note.fill('sore on the stairs')
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Week', level: 1 })).toBeVisible()
  await page.goto('/#/morning')
  await expect(back).toBeVisible()
  await expect(swelling).toBeChecked()
  await expect(note).toHaveValue('sore on the stairs')
  await page.reload()
  await expect(swelling).toBeChecked()
  await expect(note).toHaveValue('sore on the stairs')

  await page.getByRole('button', { name: 'Discard them' }).click()
  await expect(swelling).not.toBeChecked()
  await expect(note).toHaveValue('')

  await answerFine(page)
  await page.getByRole('button', { name: 'Save check' }).click()
  await page.getByRole('button', { name: 'Change this check' }).click()
  await expect(page.getByRole('radio', { name: /Yes, or none$/ })).toBeChecked()
  await expect(back).toHaveCount(0)
})

test('a result left open overnight becomes a blank form for the new morning', async ({ page }) => {
  await openCheck(page)
  await answerFine(page)
  await page.getByRole('button', { name: 'Save check' }).click()
  await expect(page.getByRole('region', { name: 'Reading' })).toBeVisible()
  await page.clock.fastForward('24:00:00')
  await expect(page.getByText('A new day: this check is for Thursday Nov 5. The check for Wednesday Nov 4 is saved as it was.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Reading' })).toHaveCount(0)
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Answer the knee questions first' })).toBeDisabled()
})

test('yesterday’s unsaved answers are never carried into today’s check', async ({ page }) => {
  await openCheck(page)
  await page.getByRole('radiogroup', { name: /^Visible swelling/ }).getByRole('radio', { name: /Yes$/ }).click()
  await page.getByRole('radiogroup', { name: /^Warmth/ }).getByRole('radio', { name: /No$/ }).click()
  await page.clock.fastForward('24:00:00')
  await expect(page.getByText('A new day: this check is for Thursday Nov 5. Your answers for Wednesday Nov 4 were not saved.')).toBeVisible()
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
})
