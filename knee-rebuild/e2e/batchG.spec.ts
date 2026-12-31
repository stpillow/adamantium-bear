import { expect, test, type Locator, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * Batch G on the built app (PROGRAM-QUESTIONS 241 to 244): the three display-only lines that are on
 * screen, on the real screens at 390 px. The plates under the load field of a plate-loaded lift,
 * following the field; "Last time" on the next week's card, for the exercise on it; the best set
 * under the picked exercise's chart on Progress. And what is not on screen: fitness, fatigue and
 * form, which is built and tested and shown nowhere until its published critiques are (244(j)).
 * The unit tests hold the words in every case (src/screens/session/CardContext.helpers.test.ts,
 * src/screens/Progress.batchG.helpers.test.ts); this is the wiring, in both engine modes.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const TUESDAY_WEEK_2 = '2026-11-10T09:00:00-05:00'

/** The app's own /api/auth answered as a signed-in tester (e2e/fixtures.ts, `me`), as in e2e/testerMode.spec.ts. */
const TESTER = { configured: true, signedIn: true, name: 'Alex', role: 'tester' }

let errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

function nowCard(page: Page): Locator {
  return page.getByRole('region', { name: 'Now' })
}

function doneButton(page: Page): Locator {
  return page.locator('[aria-label="Done bar"]').getByRole('button').last()
}

/** Slot 1 swapped to the 45° leg press, the one plate-loaded lift Session A can run at the gym the first run sets up. */
async function swapToSled(card: Locator): Promise<void> {
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Leg press, both legs')
  await card.getByRole('button', { name: 'Swap', exact: true }).click()
  await card.getByRole('button', { name: /^45° leg press/ }).click()
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('45° leg press')
}

/** The slot's three sets at the load and pain in the field, then Finish with that pain as the session's worst. */
async function logThreeAndFinish(page: Page, pain: string): Promise<void> {
  const card = nowCard(page)
  const button = doneButton(page)
  await card.getByRole('group', { name: 'Pain this exercise' }).getByRole('button', { name: pain, exact: true }).click()
  for (const n of [1, 2, 3]) {
    await expect(button).toHaveText(new RegExp(`^Done: set ${n} of 3`))
    await button.click()
  }
  await expect(button).not.toHaveText(/^Done: set 3 of 3/)
  await page.getByRole('button', { name: 'Finish session' }).last().click()
  const finish = page.getByRole('region', { name: 'Finish session' })
  await finish.getByRole('group', { name: 'Max pain during the session' }).getByRole('button', { name: pain, exact: true }).click()
  await finish.getByRole('button', { name: 'Finish session' }).click()
  await expect(page.getByRole('region', { name: 'Summary' }).getByText(`max pain ${pain}.`, { exact: false })).toBeVisible()
}

async function openOn(page: Page, when: string, path = '/'): Promise<void> {
  await page.clock.setSystemTime(new Date(when))
  await page.goto(path)
  await page.reload()
}

// Accounts are off unless a test says otherwise (e2e/fixtures.ts): this one runs the full engine, as Shawn's phone does.
test('plates follow the load field, last time is on next week’s card, the best set is on Progress, and form is on no screen', async ({ page }) => {
  await page.goto('/')
  await onboardAsShawn(page)
  await page.getByRole('button', { name: 'Start Session A' }).click()
  const card = nowCard(page)

  // A stack machine, first session: no plates to say, nothing earlier to read back.
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Leg press, both legs')
  await expect(card.getByText(/^Each side:|^Empty (sled|bar): no plates\.$/)).toHaveCount(0)
  await expect(card.getByText(/^Last time,/)).toHaveCount(0)

  // The 45° press is plates on a sled. Nothing while the app still waits for a first load (241(e)); then one side's plates.
  await swapToSled(card)
  await expect(doneButton(page)).toHaveText('Pick a load first')
  // The 0 lb ask ("Empty sled: no plates on it") is a button of its own; the plates line is the sentence that ends "no plates."
  await expect(card.getByText(/^Each side:|^Empty (sled|bar): no plates\.$/)).toHaveCount(0)
  const load = card.getByRole('textbox', { name: 'Load (lb)' })
  await load.fill('230')
  await expect(card.getByText('Each side: 2 × 45 + 25', { exact: true })).toBeVisible()
  // A load the plates can't halve says what a side is short, never a heavier stack (241(d)).
  await load.fill('93')
  await expect(card.getByText('Each side: 45, and 1.5 lb a side these plates can’t make.', { exact: true })).toBeVisible()
  // It follows the stepper as well as the keyboard.
  await load.fill('230')
  await card.getByRole('button', { name: 'Load (lb) up' }).click()
  await expect(load).not.toHaveValue('230')
  await expect(card.getByText('Each side: 2 × 45 + 25', { exact: true })).toHaveCount(0)
  await expect(card.getByText(/^Each side: 2 × 45 \+ /)).toBeVisible()
  await load.fill('230')
  await expect(card.getByText('Each side: 2 × 45 + 25', { exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390)

  await logThreeAndFinish(page, '2')

  // Progress, the same day: the one exercise logged is the one charted, with its best set under the chart.
  await page.goto('/#/progress')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Progress', level: 1 })).toBeVisible()
  const overTime = page.getByRole('region', { name: 'Load over time' })
  await expect(overTime.getByRole('button', { name: /^45° leg press/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(overTime.getByRole('heading', { name: 'Best sets', level: 4 })).toBeVisible()
  await expect(overTime.getByRole('listitem').filter({ hasText: 'Best set:' })).toHaveText('Best set: 230 lb × 10 · Tuesday Nov 3 · the only session so far')
  await expect(overTime.getByText('The best finished set at the setup the latest session used. A record, not a target: the program sets the load.', { exact: true })).toBeVisible()
  // Fitness, fatigue and form is built and on no screen (244(j)).
  await expect(page.getByText(/fitness|fatigue/i)).toHaveCount(0)
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390)

  // A week on: slot 1 is the stack leg press again, which no earlier session logged, so its card reads nothing back.
  await openOn(page, TUESDAY_WEEK_2)
  await page.getByRole('button', { name: 'Start Session A' }).click()
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Leg press, both legs')
  await expect(card.getByText(/^Last time,/)).toHaveCount(0)
  // Swapped to the sled, the card reads back that exercise's last session, with the pain that was rated, and the plates for the load in the field.
  await swapToSled(card)
  await expect(card.getByText('Last time, Tuesday Nov 3: 230 lb × 10, 10, 10 · pain 2', { exact: true })).toBeVisible()
  await expect(load).toHaveValue('230')
  await expect(card.getByText('Each side: 2 × 45 + 25', { exact: true })).toBeVisible()
  // Never the record: the runner shows no best set (243(a)).
  await expect(page.getByText(/best set/i)).toHaveCount(0)
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390)
})

test.describe('as a tester', () => {
  test.use({ me: TESTER })

  test('a tester sees the same log read back, and a best-set note that doesn’t say the program sets their load', async ({ page }) => {
    await page.goto('/')
    await onboardAsShawn(page)
    await page.getByRole('button', { name: 'Start Session A' }).click()
    const card = nowCard(page)
    await swapToSled(card)
    const load = card.getByRole('textbox', { name: 'Load (lb)' })
    // The tester's field starts at 0, which the app is still waiting on: no plates line for it.
    await expect(load).toHaveValue('0')
    await expect(card.getByText(/^Each side:|^Empty (sled|bar): no plates\.$/)).toHaveCount(0)
    await load.fill('180')
    await expect(card.getByText('Each side: 2 × 45', { exact: true })).toBeVisible()
    await logThreeAndFinish(page, '3')

    await page.goto('/#/progress')
    await page.reload()
    const overTime = page.getByRole('region', { name: 'Load over time' })
    await expect(overTime.getByRole('listitem').filter({ hasText: 'Best set:' })).toHaveText('Best set: 180 lb × 10 · Tuesday Nov 3 · the only session so far')
    await expect(overTime.getByText('The best finished set at the setup the latest session used. A record, not a target.', { exact: true })).toBeVisible()
    await expect(overTime.getByText(/the program sets the load/)).toHaveCount(0)

    await openOn(page, TUESDAY_WEEK_2)
    await page.getByRole('button', { name: 'Start Session A' }).click()
    await swapToSled(card)
    await expect(card.getByText('Last time, Tuesday Nov 3: 180 lb × 10, 10, 10 · pain 3', { exact: true })).toBeVisible()
    // Still the tester's own number to type: the line reads the log back and proposes nothing.
    await expect(load).toHaveValue('0')
  })
})
