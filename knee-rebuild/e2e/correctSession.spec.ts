import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * A finished session is not sealed: a mistyped pain rating is corrected from the Summary, the
 * reading follows, and the session stays finished.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'

/** Logs one leg press set at pain 7 in Session A of week 1 and leaves the runner open. */
async function logOneSet(page: Page) {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)
  await page.getByRole('button', { name: 'Start Session A' }).click()
  const card = page.getByRole('region', { name: 'Now' })
  const bar = page.locator('[aria-label="Done bar"]').getByRole('button').last()
  await card.getByRole('textbox', { name: 'Weight (lb)' }).fill('90')
  await card.getByRole('group', { name: 'Pain this exercise' }).getByRole('button', { name: '7', exact: true }).click()
  await expect(bar).toHaveText(/^Done: set 1 of 3/)
  await bar.click()
  await expect(card.getByRole('list', { name: 'Logged sets' }).getByRole('listitem')).toHaveCount(1)
}

async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish session' }).last().click()
  const panel = page.getByRole('region', { name: 'Finish session' })
  await panel.getByRole('button', { name: 'Finish session' }).click()
}

test('a finished session’s pain rating is corrected from the summary and stays corrected', async ({ page }) => {
  await logOneSet(page)
  await finish(page)
  const summary = page.getByRole('region', { name: 'Summary' })
  const row = summary.getByRole('listitem').filter({ hasText: 'Leg press, both legs' })
  await expect(row).toContainText('Back off')

  await summary.getByRole('button', { name: 'Correct a logged set' }).click()
  const correct = summary.getByRole('region', { name: 'Correct a logged set' })
  await correct.getByRole('button', { name: /Set 1/ }).click()
  await correct.getByRole('group', { name: /^Pain, this/ }).getByRole('button', { name: '1', exact: true }).click()
  await correct.getByRole('button', { name: 'Save set 1' }).click()
  await expect(correct.getByRole('status')).toContainText('Saved.')
  await expect(row).toContainText('Clean')

  await page.reload()
  await expect(row).toContainText('Clean')
})

test('a session finished with sets left is carried on the same day and finished again', async ({ page }) => {
  await logOneSet(page)
  await finish(page)
  const summary = page.getByRole('region', { name: 'Summary' })
  await summary.getByRole('button', { name: 'Carry on with this session' }).click()
  await summary.getByRole('button', { name: 'Yes, reopen it' }).click()
  const card = page.getByRole('region', { name: 'Now' })
  await expect(card.getByRole('list', { name: 'Logged sets' }).getByRole('listitem')).toHaveCount(1)
  await finish(page)
  await expect(summary.getByRole('listitem').filter({ hasText: 'Leg press, both legs' })).toBeVisible()
})

test('a correction that fails to save says so inside the editor and keeps the draft', async ({ page }) => {
  await logOneSet(page)
  await finish(page)
  const summary = page.getByRole('region', { name: 'Summary' })
  await summary.getByRole('button', { name: 'Correct a logged set' }).click()
  const correct = summary.getByRole('region', { name: 'Correct a logged set' })
  await correct.getByRole('button', { name: /Set 1/ }).click()
  const editor = correct.getByLabel('Correcting set 1')
  const pain = editor.getByRole('group', { name: /^Pain, this/ }).getByRole('button', { name: '1', exact: true })
  await pain.click()

  await page.evaluate(() => {
    const real = IDBObjectStore.prototype.put
    Object.assign(window, { restorePut: () => (IDBObjectStore.prototype.put = real) })
    IDBObjectStore.prototype.put = () => {
      throw new Error('disk full')
    }
  })
  await editor.getByRole('button', { name: 'Save set 1' }).click()
  await expect(editor.getByRole('alert')).toContainText('Not saved:')
  await expect(correct.getByRole('alert')).toHaveCount(1)
  await expect(pain).toHaveAttribute('aria-pressed', 'true')

  await page.evaluate(() => (window as unknown as { restorePut: () => void }).restorePut())
  await editor.getByRole('button', { name: 'Save set 1' }).click()
  await expect(correct.getByRole('status')).toContainText('Saved.')
  await expect(correct.getByRole('alert')).toHaveCount(0)
})
