/*
 * The words on the old address (M-D1; PROGRAM-QUESTIONS 238, 239). Whether to show them is
 * src/rules/host.ts's call; this only says it, from what the phone holds (src/rules/onboarding.ts):
 * - a set-up phone has a log to carry across, so it gets the steps and the way to Export;
 * - a fresh phone has nothing to carry, so it is sent to set up on the new address instead;
 * - a phone in first run that already holds rows is never told to leave them: it finishes setup
 *   here, and then reads as set up.
 */

import type { Route } from '../app/router.ts'
import type { OnboardingState } from '../rules/onboarding.ts'

export interface MovedView {
  lead: string
  /** The move, in order; empty when there is nothing to carry yet. */
  steps: string[]
  /** Whether to offer the way to Settings' Export section. */
  showExport: boolean
  link: { href: string; label: string }
}

/** Never above logging: the session runner, the morning check and the run logger (the gym rule, PROGRAM-QUESTIONS 239). */
export const HIDDEN_ON: ReadonlySet<Route['name']> = new Set<Route['name']>(['session', 'morning', 'run'])

export function movedView(host: string, state: OnboardingState): MovedView {
  const link = { href: `https://${host}`, label: `Open ${host}` }
  if (state === 'fresh') {
    return {
      lead: `Knee Rebuild has moved to ${host}. Set it up there instead: open ${host} in Safari, then Share, Add to Home Screen.`,
      steps: [],
      showExport: false,
      link,
    }
  }
  if (state === 'data-without-settings') {
    return {
      lead: `Knee Rebuild has moved to ${host}. This phone already holds part of a log: finish setting up here first, and this note will then show how to carry it across.`,
      steps: [],
      showExport: false,
      link,
    }
  }
  return {
    lead: `Knee Rebuild has moved to ${host}. Your log stays at this address until you carry it across.`,
    steps: [
      'After your last session here, Export JSON from this icon and save the file to Files.',
      `Open ${host} in Safari, then Share, Add to Home Screen.`,
      'Open the new icon and import the file on its first screen.',
      'Check that Today, Week and Progress in the new app show your last session from here.',
      'From then on, log only in the new app. Delete this icon only after that check: deleting it deletes the log it holds.',
    ],
    showExport: true,
    link,
  }
}
