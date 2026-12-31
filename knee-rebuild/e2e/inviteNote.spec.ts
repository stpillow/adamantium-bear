import { expect, test, type Page } from './fixtures.ts'

/* Where an invite code goes, said on the first setup screen only to a signed-out phone on a deployment with accounts. */

const sentence = (page: Page) => page.getByText('Have an invite code? Set up first. Then open More, Settings, and type it under Account.')
const setUp = (page: Page) => page.getByRole('button', { name: 'Set up this phone' })

test.describe('signed out, with accounts on', () => {
  test.use({ me: { configured: true, signedIn: false } })

  test('the first screen says where the code goes, and asks for none there', async ({ page }) => {
    await page.goto('/')
    await expect(sentence(page)).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Invite code' })).toHaveCount(0)
  })
})

test('accounts off: nothing about a code', async ({ page }) => {
  // The note follows the account answer, so wait for it before asserting an absence.
  const answered = page.waitForResponse((r) => r.url().includes('/api/auth'))
  await page.goto('/')
  await answered
  await expect(setUp(page)).toBeVisible()
  await expect(sentence(page)).toHaveCount(0)
})
