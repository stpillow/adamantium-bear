import { expect, test } from './fixtures.ts'
import { onboardAsShawn } from './firstRun.ts'

/*
 * Progress on the built app: the published critiques of the load warning's method (Shawn's Nov 17
 * decision 3, "yes published critiques should always show"; PROGRAM-QUESTIONS 277 to 279). On a
 * phone that has logged nothing, with nothing tapped, the warning's line is followed by the
 * sentence that its method is contested, and the section ends with the nine papers that dispute
 * it, open. KOOS carries the same two pieces since the Dec 31 review (278c): its sentence above
 * the scores, and seven critiques open under the form's button. The other studies of each wait
 * behind a tap. The unit tests render both sections in every state they have
 * (src/screens/Evidence.helpers.test.ts); this is the real screen, the tap, the 44 px links and
 * the network: the page never leaves its own origin.
 */

/** Tuesday of week 1: a fresh phone, nothing logged. */
const TUESDAY_WEEK_1 = '2026-11-03T09:00:00-05:00'
const SAYS =
  'The acute:chronic workload ratio behind this warning is contested in published research: some studies link its spikes to injury, while the papers listed below dispute its statistics, its value as a predictor, or the benefit of managing training by it.'
const INDIRECT = 'Each is indirect for your knee (not a non-operative multi-ligament sprain, or a different outcome), which costs one GRADE level unless it is already very low.'
const CRITIQUES = [
  'Dalen-Lorentsen et al., 2021, Randomized trial: Moderate certainty (GRADE).',
  'Ding et al., 2026, Meta-analysis: Very low certainty (GRADE).',
  'Impellizzeri et al., 2021, Cohort study: Very low certainty (GRADE).',
  'Nakaoka et al., 2021, Cohort study: Very low certainty (GRADE).',
  // Three by the same first author in the same year: each takes a letter, so none reads like another.
  'Impellizzeri et al., 2020a, Expert consensus or opinion: Very low certainty (GRADE).',
  'Impellizzeri et al., 2020b, Expert consensus or opinion: Very low certainty (GRADE).',
  'Impellizzeri et al., 2020c, Expert consensus or opinion: Very low certainty (GRADE).',
  'Wang et al., 2020, Narrative review: Very low certainty (GRADE).',
  'Lolli et al., 2019, Expert consensus or opinion: Very low certainty (GRADE).',
]
const KOOS_SAYS =
  'The KOOS is contested in published research: its developers and a review report it reliable and valid, while the papers listed below dispute its five-part structure, the relevance of its items after ACL injury, or how it separates high scorers.'
const KOOS_CRITIQUES = [
  'Searle et al., 2026, Cohort study: Very low certainty (GRADE).',
  'Quintana et al., 2024, Cross-sectional study: Very low certainty (GRADE).',
  'Hansen et al., 2022, Systematic review: Very low certainty (GRADE).',
  'Marmura et al., 2022, Cross-sectional study: Very low certainty (GRADE).',
  'van Meer et al., 2013, Cohort study: Very low certainty (GRADE).',
  'Hambly et al., 2010, Cross-sectional study: Very low certainty (GRADE).',
  'Comins et al., 2008, Cross-sectional study: Very low certainty (GRADE).',
]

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
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

test('the load warning never stands alone: its critiques are open with nothing tapped, the other studies and KOOS’s open on a tap, and the page never leaves its origin', async ({ page }) => {
  const origin = new URL(page.url()).origin
  const elsewhere: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('data:') && new URL(r.url()).origin !== origin) elsewhere.push(r.url())
  })
  await page.goto('/#/progress')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Progress', level: 1 })).toBeVisible()

  // Nothing logged, nothing tapped: the warning's line, then the sentence, then (after the chart's stand-in) the papers.
  const load = page.getByRole('region', { name: 'Weekly training load' })
  const warning = load.getByText('Nothing logged yet. The comparison starts 35 days after the first session or run.')
  const says = load.getByText(SAYS)
  const standIn = load.getByText('Log a session or run to see this.', { exact: false })
  const heading = load.getByRole('heading', { name: 'Published critiques', level: 3 })
  for (const part of [warning, says, standIn, heading]) await expect(part).toBeVisible()
  const top = async (l: typeof warning) => (await l.boundingBox())?.y ?? Number.NaN
  expect(await top(says)).toBeGreaterThan(await top(warning))
  expect(await top(standIn)).toBeGreaterThan(await top(says))
  expect(await top(heading)).toBeGreaterThan(await top(standIn))

  await expect(load.getByText(INDIRECT)).toBeVisible()
  const papers = load.getByRole('list', { name: 'Published critiques' }).getByRole('listitem')
  await expect(papers).toHaveCount(9)
  for (const [i, line] of CRITIQUES.entries()) await expect(papers.nth(i).getByText(line)).toBeVisible()
  // Who was studied sits under each grade, and a takeaway read from less than the paper says so.
  await expect(papers.nth(0).getByText(/^Studied: 482 elite youth footballers/)).toBeVisible()
  await expect(papers.nth(0).getByText(/\(abstract only\)/)).toBeVisible()
  await expect(papers.nth(8).getByText('(title only: the record has no abstract)')).toBeVisible()
  await expect(papers.nth(1).getByText(/\((?:abstract|title) only/)).toHaveCount(0)
  // The lettered three carry the letter into their links' names, so each link says which paper it opens.
  for (const [i, letter] of [[4, 'a'], [5, 'b'], [6, 'c']] as const) {
    await expect(papers.nth(i).getByRole('link', { name: `PubMed: Impellizzeri et al., 2020${letter}, opens in the browser` })).toHaveCount(1)
  }
  await expect(load.getByRole('link', { name: /^PubMed: Impellizzeri et al\., 2020[a-c]?, opens in the browser$/ })).toHaveCount(3)

  // A link is a plain anchor that opens the browser, 44 px tall; the page itself fetches nothing from it.
  const pubmed = papers.nth(0).getByRole('link', { name: 'PubMed: Dalen-Lorentsen et al., 2021, opens in the browser' })
  await expect(pubmed).toHaveAttribute('href', /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/)
  await expect(pubmed).toHaveAttribute('target', '_blank')
  await expect(pubmed).toHaveAttribute('rel', 'noopener noreferrer')
  expect((await pubmed.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  await expect(load.getByText('Citations found through Europe PMC and PubMed (US National Library of Medicine).')).toBeVisible()
  await expect(load.getByText('Studies open in the browser; the app itself never contacts these sites.')).toBeVisible()

  // The studies behind the load: closed until tapped, then two groups, ten studies, and closed again.
  await expect(load.getByRole('heading', { name: 'Studies behind the training load', level: 3 })).toBeVisible()
  const show = load.getByRole('button', { name: 'Show 10 studies' })
  await expect(show).toHaveAttribute('aria-expanded', 'false')
  expect((await show.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  await expect(load.getByText('Foster et al., 2001', { exact: false })).toHaveCount(0)
  await show.click()
  const hide = load.getByRole('button', { name: 'Hide studies' })
  await expect(hide).toHaveAttribute('aria-expanded', 'true')
  await expect(load.getByRole('heading', { name: 'The recent rate against the longer one', level: 4 })).toBeVisible()
  await expect(load.getByRole('heading', { name: 'Session RPE, the effort number each load is built from', level: 4 })).toBeVisible()
  const comparison = load.getByRole('list', { name: 'The recent rate against the longer one' }).getByRole('listitem')
  const sessionRpe = load.getByRole('list', { name: 'Session RPE, the effort number each load is built from' }).getByRole('listitem')
  await expect(comparison).toHaveCount(6)
  await expect(sessionRpe).toHaveCount(4)
  await expect(sessionRpe.getByText('Foster et al., 2001, Cross-sectional study: Very low certainty (GRADE).')).toBeVisible()
  // A study carried by both groups shows once, with the comparison.
  await expect(load.getByText('Hulin et al., 2014', { exact: false })).toHaveCount(1)
  await expect(comparison.getByText('Hulin et al., 2014', { exact: false })).toHaveCount(1)
  await expect(papers).toHaveCount(9)
  await hide.click()
  await expect(load.getByRole('button', { name: 'Show 10 studies' })).toHaveAttribute('aria-expanded', 'false')
  await expect(comparison).toHaveCount(0)
  await expect(sessionRpe).toHaveCount(0)
  await expect(papers).toHaveCount(9)

  // KOOS, the same two pieces: its sentence above the scores' place, then the form's button, then seven critiques, open.
  const koos = page.getByRole('region', { name: 'KOOS' })
  const koosSays = koos.getByText(KOOS_SAYS)
  const koosEmpty = koos.getByText('No questionnaire entries yet.', { exact: false })
  const koosForm = koos.getByRole('button', { name: 'Open the KOOS form' })
  const koosHeading = koos.getByRole('heading', { name: 'Published critiques', level: 3 })
  for (const part of [koosSays, koosEmpty, koosForm, koosHeading]) await expect(part).toBeVisible()
  expect(await top(koosEmpty)).toBeGreaterThan(await top(koosSays))
  expect(await top(koosForm)).toBeGreaterThan(await top(koosEmpty))
  expect(await top(koosHeading)).toBeGreaterThan(await top(koosForm))
  await expect(koos.getByText(INDIRECT)).toBeVisible()
  const koosPapers = koos.getByRole('list', { name: 'Published critiques' }).getByRole('listitem')
  await expect(koosPapers).toHaveCount(7)
  for (const [i, line] of KOOS_CRITIQUES.entries()) await expect(koosPapers.nth(i).getByText(line)).toBeVisible()
  // The one read in full carries no mark; the others say abstract only.
  await expect(koosPapers.nth(1).getByText(/\((?:abstract|title) only/)).toHaveCount(0)
  await expect(koosPapers.nth(0).getByText('(abstract only)')).toBeVisible()
  const koosLink = koosPapers.nth(0).getByRole('link', { name: 'PubMed: Searle et al., 2026, opens in the browser' })
  await expect(koosLink).toHaveAttribute('href', /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/)
  expect((await koosLink.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  // Its other studies wait behind a tap, under the critiques.
  await expect(koos.getByRole('heading', { name: 'Studies behind KOOS', level: 3 })).toBeVisible()
  const koosStudies = koos.getByRole('list', { name: 'Studies behind KOOS' }).getByRole('listitem')
  await expect(koosStudies).toHaveCount(0)
  const koosShow = koos.getByRole('button', { name: 'Show 6 studies' })
  await expect(koosShow).toHaveAttribute('aria-expanded', 'false')
  expect(await top(koosShow)).toBeGreaterThan(await top(koosHeading))
  await koosShow.click()
  await expect(koosStudies).toHaveCount(6)
  await expect(koos.getByText('Frobell et al., 2010, Randomized trial: Moderate certainty (GRADE).')).toBeVisible()
  await expect(koos.getByText('Citations found through Europe PMC and PubMed (US National Library of Medicine).')).toBeVisible()
  await expect(koosPapers).toHaveCount(7)
  // The load section's papers are its own: neither list borrows from the other.
  await expect(koos.getByText('acute:chronic', { exact: false })).toHaveCount(0)
  await expect(load.getByText('The KOOS is contested', { exact: false })).toHaveCount(0)

  // Nothing on the page is wider than the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  expect(elsewhere).toEqual([])
})

test('with a run logged the warning changes its words and the critiques stay exactly as they were', async ({ page }) => {
  await page.goto('/#/progress')
  const load = page.getByRole('region', { name: 'Weekly training load' })
  await expect(load.getByText('Nothing logged yet.', { exact: false })).toBeVisible()
  await expect(load.getByText(SAYS)).toBeVisible()
  const papers = load.getByRole('list', { name: 'Published critiques' }).getByRole('listitem')
  const critiques = async () => (await papers.allInnerTexts()).join('\n')
  const before = await critiques()
  expect(before).toContain(CRITIQUES[0])

  // Today's run, through the run logger as the phone would: 30 minutes at RPE 4, pain 1.
  await page.goto('/#/run')
  await expect(page.getByRole('heading', { name: 'Log a run', level: 1 })).toBeVisible()
  const type = page.getByRole('radiogroup', { name: 'Type' })
  if ((await type.getByRole('radio', { checked: true }).count()) === 0) await type.getByRole('radio').first().click()
  await page.getByLabel('Minutes', { exact: true }).fill('30')
  await page.getByRole('group', { name: 'Effort (RPE)' }).getByRole('button', { name: '4', exact: true }).click()
  await page.getByRole('group', { name: 'Max pain during the run' }).getByRole('button', { name: '1', exact: true }).click()
  await page.getByRole('button', { name: 'Save run', exact: true }).click()
  await expect(page.getByRole('status')).toBeVisible()

  await page.goto('/#/progress')
  await expect(load.getByText('No comparison yet: the smoothed rates need 35 days of history.', { exact: false })).toBeVisible()
  await expect(load.getByText('Nothing logged yet.', { exact: false })).toHaveCount(0)
  // The chart is there now, and the sentence still sits between the warning and it.
  const top = async (l: ReturnType<typeof load.getByText>) => (await l.boundingBox())?.y ?? Number.NaN
  const says = load.getByText(SAYS)
  await expect(says).toBeVisible()
  expect(await top(says)).toBeGreaterThan(await top(load.getByText('No comparison yet:', { exact: false })))
  expect(await top(load.getByRole('img').first())).toBeGreaterThan(await top(says))
  await expect(papers).toHaveCount(9)
  expect(await critiques()).toBe(before)
})
