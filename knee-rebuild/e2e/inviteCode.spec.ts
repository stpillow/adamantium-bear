import { expect, test, type Route } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * The invite-code field (hardening auth-8): Enter on the keyboard redeems, as the Redeem button
 * does; the field is named by the label that is on screen; and a refusal is tied to the field
 * (described by it, marked invalid) with focus back in it, so a screen reader hears the reason on the
 * field and a thumb is already where the code is corrected.
 */

const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const REFUSED = 'That code didn’t work. Check each character and try again.'
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const isAuth = (action: string) => (url: URL) => url.pathname === '/api/auth' && url.searchParams.get('action') === action

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(TUESDAY_WEEK_1) })
  await page.route(isAuth('me'), (route) => json(route, { configured: true, signedIn: false }))
  await page.goto('/')
  await onboardAsShawn(page)
  await page.goto('/#/settings')
})

test('Enter in the field redeems the code, and the field is named by its visible label', async ({ page }) => {
  const posted: string[] = []
  await page.route(isAuth('redeem'), (route) => {
    posted.push(route.request().postData() ?? '')
    return json(route, { configured: true, signedIn: true, name: 'Alex', role: 'tester' })
  })
  const account = page.getByRole('region', { name: 'Account' })
  // Named by the words on screen, not by a hidden label of its own.
  const field = account.getByRole('textbox', { name: 'Have an invite code?', exact: true })
  await expect(field).toHaveAttribute('enterkeyhint', 'go')
  await field.fill('7K3M-Q9X2-T4HB-8RD7')
  await field.press('Enter')
  await expect(account.getByText('Signed in as Alex, a tester.')).toBeVisible()
  expect(posted).toEqual(['{"code":"7K3M-Q9X2-T4HB-8RD7"}'])
})

test('a refused code is said on the field itself: described by it, marked invalid, once, with focus back in the field', async ({ page }) => {
  await page.route(isAuth('redeem'), (route) => json(route, { error: 'x' }, 401))
  const account = page.getByRole('region', { name: 'Account' })
  const field = account.getByRole('textbox', { name: 'Have an invite code?', exact: true })
  await expect(field).not.toHaveAttribute('aria-invalid', 'true')
  await field.fill('7K3M-Q9X2-T4HB-8RD7')
  await account.getByRole('button', { name: 'Redeem' }).click()

  await expect(account.getByRole('alert')).toHaveText(REFUSED)
  await expect(account.getByText(REFUSED)).toHaveCount(1)
  await expect(field).toHaveAccessibleDescription(REFUSED)
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('7K3M-Q9X2-T4HB-8RD7')
  // The sentence sits with the field, above the button, not under the notes below it.
  const sentence = await account.getByRole('alert').boundingBox()
  const button = await account.getByRole('button', { name: 'Redeem' }).boundingBox()
  expect(sentence?.y ?? Infinity).toBeLessThan(button?.y ?? 0)

  // A code that isn't one is refused before it is sent, on the field in the same way.
  await field.fill('NOPE')
  await field.press('Enter')
  await expect(field).toHaveAccessibleDescription('A code is 16 letters and numbers; that was 4.')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toBeFocused()
})
