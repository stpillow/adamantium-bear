import { expect, test, type Page } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * The account calls on a connection that has stalled (hardening rob-4, auth-3): a phone that says it
 * is online with no working network, which a gym basement makes of it. The Account section used to
 * stay hidden until /api/auth answered, which on a stalled connection was never, and Redeem stayed on
 * "Redeeming…" until the browser gave up. Now it opens on the answer the phone last kept, says the
 * check is being asked, and each call ends at its deadline with a sentence. A Redeem that runs out is
 * followed by one account check (the sign-in may have landed and only the answer been lost), so its
 * sentence comes after both deadlines, 18 s. The deadlines are the browser's own
 * (AbortSignal.timeout), so these tests wait them out in real time.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const isAuth = (action: string) => (url: URL) => url.pathname === '/api/auth' && url.searchParams.get('action') === action
const TIMED_OUT = 'The account check got no answer in time, so this is the last answer this phone kept. It asks again the next time Settings opens.'

/** The answer this phone last kept, written the way the app keeps it. */
async function keep(page: Page, answer: unknown): Promise<void> {
  await page.evaluate((kept) => window.localStorage.setItem('knee-rebuild:account', JSON.stringify(kept)), answer)
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.goto('/')
  await onboardAsShawn(page)
})

test.afterEach(async ({ page }) => {
  // The stalled requests are still open: let them go without a complaint.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('signed in, with the check stalled: the section shows the kept answer at once, says it is checking, then that it got no answer', async ({ page }) => {
  await keep(page, { configured: true, signedIn: true, name: 'Shawn', role: 'admin' })
  // Never answered: the request stays open until the app's own deadline ends it.
  await page.route(isAuth('me'), () => undefined)
  await page.goto('/#/settings')
  await page.reload()

  const account = page.getByRole('region', { name: 'Account' })
  await expect(account).toBeVisible({ timeout: 4_000 })
  await expect(account.getByText('Signed in as Shawn, the admin.')).toBeVisible()
  await expect(account.getByText(/As of the last time this phone was online\.$/)).toBeVisible()
  await expect(account.getByText('Checking the account…')).toBeVisible()
  // Sign out waits for the check: its answer would otherwise land on top of the sign-out.
  await expect(account.getByRole('button', { name: 'Sign out' })).toBeDisabled()

  await expect(account.getByText(TIMED_OUT)).toBeVisible({ timeout: 15_000 })
  await expect(account.getByText('Checking the account…')).toHaveCount(0)
  await expect(account.getByText('Signed in as Shawn, the admin.')).toBeVisible()
  await expect(account.getByRole('button', { name: 'Sign out' })).toBeEnabled()
})

test('signed out, with the check and then the redeem stalled: each ends in a sentence, and the code stays in the field', async ({ page }) => {
  await keep(page, { configured: true, signedIn: false })
  await page.route(isAuth('me'), () => undefined)
  await page.route(isAuth('redeem'), () => undefined)
  await page.goto('/#/settings')
  await page.reload()

  const account = page.getByRole('region', { name: 'Account' })
  await expect(account).toBeVisible({ timeout: 4_000 })
  const field = account.getByRole('textbox', { name: /invite code/i })
  const redeem = account.getByRole('button', { name: 'Redeem' })
  await expect(account.getByText('Checking the account…')).toBeVisible()
  await expect(redeem).toBeDisabled()

  await expect(account.getByText(TIMED_OUT)).toBeVisible({ timeout: 15_000 })
  await expect(redeem).toBeEnabled()
  await field.fill('7K3M-Q9X2-T4HB-8RD7')
  await redeem.click()
  await expect(account.getByRole('button', { name: 'Redeeming…' })).toBeDisabled()

  await expect(account.getByRole('alert')).toHaveText('The app’s server didn’t answer in time. Check the connection and try again.', { timeout: 30_000 })
  await expect(redeem).toBeEnabled()
  await expect(field).toHaveValue('7K3M-Q9X2-T4HB-8RD7')
})

test('a redeem that signed the phone in but whose answer never came: the check that follows shows the sign-in, not a failure', async ({ page }) => {
  await keep(page, { configured: true, signedIn: false })
  let me: unknown = { configured: true, signedIn: false }
  await page.route(isAuth('me'), (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(me) }))
  // The server takes the code, and the answer is lost on the way back.
  await page.route(isAuth('redeem'), () => {
    me = { configured: true, signedIn: true, name: 'Shawn', role: 'admin' }
  })
  await page.goto('/#/settings')
  await page.reload()

  const account = page.getByRole('region', { name: 'Account' })
  await account.getByRole('textbox', { name: /invite code/i }).fill('7K3M-Q9X2-T4HB-8RD7')
  await account.getByRole('button', { name: 'Redeem' }).click()

  await expect(account.getByText('Signed in as Shawn, the admin.')).toBeVisible({ timeout: 20_000 })
  await expect(account.getByRole('alert')).toHaveCount(0)
  await expect(account.getByRole('textbox', { name: /invite code/i })).toHaveCount(0)
})

test('with the check answered, the section shows the answer and no checking line is left behind', async ({ page }) => {
  await page.route(isAuth('me'), (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ configured: true, signedIn: true, name: 'Shawn', role: 'admin' }) }))
  await page.goto('/#/settings')
  await page.reload()

  const account = page.getByRole('region', { name: 'Account' })
  await expect(account.getByText('Signed in as Shawn, the admin.')).toBeVisible()
  await expect(account.getByRole('button', { name: 'Sign out' })).toBeEnabled()
  await expect(account.getByText('Checking the account…')).toHaveCount(0)
  await expect(account.getByText(/As of the last time this phone was online\.$/)).toHaveCount(0)
})
