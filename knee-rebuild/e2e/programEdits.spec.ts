import { expect, test, type Locator, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/* The Program screen's edits on the built app: what can be taken back, and what survives leaving. */

/** Tuesday of week 1: Phase 1, as a fresh phone starts. */
const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

let errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)
  await viaMore(page)
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

/** To Program the way Shawn goes: More, then its button, so Back stays inside the app. */
async function viaMore(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Program', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Program', level: 1 })).toBeVisible()
  await expect(page.getByText('Opening storage…')).toHaveCount(0)
}

const addedToA = (page: Page): Locator => page.getByRole('region', { name: 'Session A, exercises you added' })

test('Remove on an added exercise says so, and Put it back restores it with its own sets', async ({ page }) => {
  const added = addedToA(page)
  await added.getByRole('button', { name: 'Add an exercise' }).click()
  await added.getByRole('combobox').selectOption({ label: 'Dumbbell curl' })
  await added.getByRole('button', { name: 'Sets up' }).click()
  await added.getByRole('button', { name: 'Add to Session A' }).click()
  const row = added.getByRole('listitem').filter({ hasText: 'Dumbbell curl' })
  await expect(row).toContainText('4 ×')

  await added.getByRole('button', { name: 'Remove Dumbbell curl, added exercise 1' }).click()
  const words = added.getByText('Removed Dumbbell curl from Session A.')
  const putBack = added.getByRole('button', { name: 'Put it back' })
  await expect(words).toBeInViewport()
  await expect(putBack).toBeInViewport()

  await viaMore(page)
  await expect(words).toBeVisible()
  await putBack.click()
  await expect(putBack).toHaveCount(0)
  await expect(row).toContainText('4 ×')
})

/** No CSS scroll anchoring, as on an iPhone before iOS 27: only what the app does keeps a tap's place. */
async function withoutScrollAnchoring(page: Page): Promise<void> {
  await page.addStyleTag({ content: 'html, body, * { overflow-anchor: none !important; }' })
}

/** Where an element sits on screen now: its top, in CSS px from the top of the viewport. */
async function topOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('not on the page')
  return box.y
}

/** Puts an element's center at `y` px from the top of the viewport, where a thumb taps. */
async function scrollTo(page: Page, locator: Locator, y: number): Promise<void> {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  if (!box) throw new Error('not on the page')
  await page.mouse.wheel(0, box.y + box.height / 2 - y)
  await expect(async () => expect(Math.abs((await topOf(locator)) + box.height / 2 - y)).toBeLessThan(4)).toPass()
}

const LEG_PRESS = 'Leg press, both legs'

/** Phase 1 A's first slot, the leg press: its list item. */
function legPressSlot(page: Page): Locator {
  return page.getByRole('region', { name: 'Session A' }).getByRole('listitem').filter({ has: page.getByRole('heading', { name: LEG_PRESS, level: 3 }) })
}

const editLegPress = (page: Page) => page.getByRole('button', { name: `Edit cues and substitutions for ${LEG_PRESS}, slot 1` })

for (const anchoring of [false, true]) {
  test(`adding a substitution answers where it was tapped, with Undo${anchoring ? ', with scroll anchoring' : ''}`, async ({ page }) => {
    if (!anchoring) await withoutScrollAnchoring(page)
    const slot = legPressSlot(page)
    await editLegPress(page).click()
    await slot.getByRole('button', { name: 'Add a substitution' }).click()
    await slot.getByRole('button', { name: /^Show the other \d+ exercises$/ }).click()
    const add = slot.getByRole('button', { name: 'Add Wall sit', exact: true })
    await scrollTo(page, add, 560)
    const before = await topOf(add)
    await add.click()

    const words = slot.getByText('Added Wall sit. It is number 4 in the order.')
    await expect(words).toBeInViewport()
    expect(Math.abs((await topOf(words)) - before)).toBeLessThan(40)
    const undo = slot.getByRole('button', { name: 'Undo adding Wall sit' })
    await expect(undo).toBeInViewport()
    await expect(slot.getByRole('listitem').filter({ has: page.getByText('Added Wall sit. It is number 4 in the order.') }).last().locator('xpath=preceding-sibling::li[1]')).toContainText('Leg extension')
    await expect(slot.getByRole('button', { name: 'Add Leg extension' })).toBeVisible()

    await undo.click()
    await expect(add).toBeVisible()
    await expect(slot.getByRole('button', { name: /^Remove (?!cue)/ })).toHaveCount(3)
  })
}

/** Typed in a field and left by the back gesture: `fill` keeps the focus there, so no blur is sent. */
async function rewordAndGoBack(page: Page, text: string): Promise<Locator> {
  const slot = legPressSlot(page)
  await editLegPress(page).click()
  await slot.getByRole('textbox', { name: 'Cue 1' }).fill(text)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Program', level: 1 })).toHaveCount(0)
  await viaMore(page)
  return slot
}

test('a reworded cue is saved when the screen is left mid-edit', async ({ page }) => {
  const slot = await rewordAndGoBack(page, 'Push the whole foot through the plate')
  await expect(slot.getByRole('listitem').filter({ hasText: 'Push the whole foot through the plate' })).toHaveCount(1)
  await expect(slot.getByText('Edited', { exact: false })).toBeVisible()
})

test('a reword too long to save leaves the cue standing, and the slot says why', async ({ page }) => {
  const written = await legPressSlot(page).getByRole('list').first().getByRole('listitem').first().innerText()
  const slot = await rewordAndGoBack(page, 'x'.repeat(230))
  await expect(slot.getByRole('list').first().getByRole('listitem').first()).toHaveText(written)
  await expect(slot.getByText('Cue 1 is kept as it was until it fits.', { exact: false })).toBeVisible()
})

test('the buttons above the sessions jump to one, and it has a way back', async ({ page }) => {
  const jumps = page.getByRole('navigation', { name: 'Sessions this phase' })
  for (const button of await jumps.getByRole('button').all()) expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  await jumps.getByRole('button', { name: 'Go to Session C, 8 slots' }).click()
  const heading = page.getByRole('heading', { name: 'Session C', level: 2 })
  await expect(heading).toBeInViewport()
  await expect(heading).toBeFocused()
  await page.getByRole('region', { name: 'Session C', exact: true }).getByRole('button', { name: 'Back to the session buttons' }).click()
  await expect(jumps).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
