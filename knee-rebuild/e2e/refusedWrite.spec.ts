import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * A write the phone refuses is said in words, never swallowed (hardening rob-5): the VO2 reading on
 * Progress, the KOOS form and the ACL-RSI form each used to drop a refused save or delete without a
 * word, leaving the button as it was and nothing stored. The refusal is staged the way a full phone
 * makes it: the named store's write throws QuotaExceededError.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const REFUSAL = 'The quota has been exceeded.'

/**
 * The sentence, with the phone's reason inside its brackets. Dexie repeats a thrown error's name and
 * message after the message itself, so the reason is matched from its start, not to its end.
 */
const said = (before: string, after: string): RegExp => {
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${literal(`${before} (${REFUSAL}`)}[\\s\\S]*${literal(`). ${after}`)}$`)
}

/** From here on, writes and deletes on this store are refused; `allowWrites` lifts it. */
async function refuseWrites(page: Page, store: string): Promise<void> {
  await page.evaluate(
    ({ name, message }) => {
      const w = window as unknown as { __refusedStore?: string | null; __refusalPatched?: boolean }
      w.__refusedStore = name
      if (w.__refusalPatched) return
      w.__refusalPatched = true
      for (const method of ['put', 'add', 'delete'] as const) {
        const real = IDBObjectStore.prototype[method] as (this: IDBObjectStore, ...args: unknown[]) => IDBRequest
        ;(IDBObjectStore.prototype as unknown as Record<string, unknown>)[method] = function (this: IDBObjectStore, ...args: unknown[]) {
          if (this.name === w.__refusedStore) throw new DOMException(message, 'QuotaExceededError')
          return real.apply(this, args)
        }
      }
    },
    { name: store, message: REFUSAL },
  )
}

async function allowWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    ;(window as unknown as { __refusedStore?: string | null }).__refusedStore = null
  })
}

/** How many rows the store holds, read straight from IndexedDB. */
async function rowCount(page: Page, store: string): Promise<number> {
  return page.evaluate(
    (name) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('knee-rebuild')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const count = db.transaction(name, 'readonly').objectStore(name).count()
          count.onsuccess = () => {
            db.close()
            resolve(count.result)
          }
          count.onerror = () => reject(count.error)
        }
      }),
    store,
  )
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)
})

test('a VO2 reading the phone refuses to save or delete is said in words, and the typed number stays', async ({ page }) => {
  await page.goto('/#/progress')
  const section = page.getByRole('region', { name: 'VO2 max' })
  const field = section.getByLabel(/^Today’s reading/)
  await field.fill('48')

  await refuseWrites(page, 'vo2Readings')
  await section.getByRole('button', { name: 'Save reading' }).click()
  await expect(section.getByRole('alert')).toHaveText(said('The reading did not save', 'Nothing was written; tap Save again.'))
  await expect(field).toHaveValue('48')
  await expect(section.getByRole('button', { name: 'Save reading' })).toBeEnabled()
  expect(await rowCount(page, 'vo2Readings')).toBe(0)

  // The same tap again, once the phone takes writes: saved, and the sentence is gone.
  await allowWrites(page)
  await section.getByRole('button', { name: 'Save reading' }).click()
  await expect(section.getByRole('button', { name: 'Delete' })).toHaveCount(1)
  await expect(section.getByRole('alert')).toHaveCount(0)

  await refuseWrites(page, 'vo2Readings')
  await section.getByRole('button', { name: 'Delete' }).click()
  await expect(section.getByRole('alert')).toHaveText(said('The reading was not deleted', 'It is still on this phone; tap Delete again.'))
  await expect(section.getByRole('button', { name: 'Delete' })).toHaveCount(1)
  expect(await rowCount(page, 'vo2Readings')).toBe(1)
})

test('a KOOS questionnaire the phone refuses to save or delete is said in words, and the answers stay', async ({ page }) => {
  await page.goto('/#/koos')
  await expect(page.getByRole('heading', { level: 1, name: 'KOOS' })).toBeVisible()
  // One landmark a subscale: Pain's second block of questions is not a second region called pain.
  await expect(page.getByRole('region', { name: /^pain$/i })).toHaveCount(1)
  const first = page.getByRole('group').first().getByRole('button').first()
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  const save = page.getByRole('region', { name: 'Save' })

  await refuseWrites(page, 'koosEntries')
  await save.getByRole('button', { name: 'Save the questionnaire' }).click()
  await expect(save.getByRole('alert')).toHaveText(said('The questionnaire did not save', 'Nothing was written and your answers are still here; tap Save again.'))
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(save.getByRole('status')).toHaveCount(0)
  expect(await rowCount(page, 'koosEntries')).toBe(0)

  await allowWrites(page)
  await save.getByRole('button', { name: 'Save the questionnaire' }).click()
  await expect(save.getByRole('status')).toHaveText('Saved. The subscale trends are on Progress.')
  await expect(save.getByRole('alert')).toHaveCount(0)

  const entries = page.getByRole('region', { name: 'Entries' })
  await refuseWrites(page, 'koosEntries')
  await entries.getByRole('button', { name: 'Delete' }).click()
  await expect(entries.getByRole('alert')).toHaveText(said('The entry was not deleted', 'It is still on this phone; tap Delete again.'))
  expect(await rowCount(page, 'koosEntries')).toBe(1)
})

test('an ACL-RSI questionnaire the phone refuses to save or delete is said in words, and the answers stay', async ({ page }) => {
  await page.goto('/#/acl-rsi')
  await expect(page.getByRole('heading', { level: 1, name: 'ACL-RSI' })).toBeVisible()
  // Each question's scale is a fieldset: one tap rates it.
  const scales = page.locator('fieldset')
  await expect(scales).toHaveCount(12)
  for (let i = 0; i < 12; i++) await scales.nth(i).getByRole('button', { name: '7', exact: true }).click()
  const save = page.getByRole('region', { name: 'Save' })

  await refuseWrites(page, 'aclRsiEntries')
  await save.getByRole('button', { name: 'Save the questionnaire' }).click()
  await expect(save.getByRole('alert')).toHaveText(said('The questionnaire did not save', 'Nothing was written and your answers are still here; tap Save again.'))
  await expect(scales.first().getByRole('button', { name: '7', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(save.getByRole('status')).toHaveCount(0)
  expect(await rowCount(page, 'aclRsiEntries')).toBe(0)

  await allowWrites(page)
  await save.getByRole('button', { name: 'Save the questionnaire' }).click()
  await expect(save.getByRole('status')).toBeVisible()
  await expect(save.getByRole('alert')).toHaveCount(0)

  const entries = page.getByRole('region', { name: 'Entries' })
  await refuseWrites(page, 'aclRsiEntries')
  await entries.getByRole('button', { name: 'Delete' }).click()
  await expect(entries.getByRole('alert')).toHaveText(said('The entry was not deleted', 'It is still on this phone; tap Delete again.'))
  expect(await rowCount(page, 'aclRsiEntries')).toBe(1)
})
