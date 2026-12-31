import type { Page } from '@playwright/test'

/** Answers the morning check's four knee questions the good way: the left column, top to bottom. */
export async function answerFine(page: Page): Promise<void> {
  for (const [question, answer] of [
    ['Stiffness gone within 30 minutes', 'Yes, or none'],
    ['Worse than', 'No'],
    ['Visible swelling', 'No'],
    ['Warmth', 'No'],
  ] as const) {
    await page
      .getByRole('radiogroup', { name: new RegExp('^' + question) })
      .getByRole('radio', { name: new RegExp(answer + '$') })
      .click()
  }
}
