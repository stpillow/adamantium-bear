import { describe, expect, it } from 'vitest'
import { HOME_HOST, HOME_URL } from '../rules/host.ts'
import { HIDDEN_ON, movedView } from './MovedNotice.helpers.ts'

describe('movedView (M-D1, PROGRAM-QUESTIONS 239)', () => {
  it('a set-up phone gets the new address, the steps in order and the way to Export', () => {
    const view = movedView(HOME_HOST, 'onboarded')
    expect(view.lead).toBe('Knee Rebuild has moved to knee.shawnpillow.com. Your log stays at this address until you carry it across.')
    expect(view.steps).toEqual([
      'After your last session here, Export JSON from this icon and save the file to Files.',
      'Open knee.shawnpillow.com in Safari, then Share, Add to Home Screen.',
      'Open the new icon and import the file on its first screen.',
      'Check that Today, Week and Progress in the new app show your last session from here.',
      'From then on, log only in the new app. Delete this icon only after that check: deleting it deletes the log it holds.',
    ])
    expect(view.showExport).toBe(true)
    expect(view.link).toEqual({ href: HOME_URL, label: 'Open knee.shawnpillow.com' })
  })

  it('a fresh phone has nothing to carry: it is sent to set up on the new address, with no Export', () => {
    const view = movedView(HOME_HOST, 'fresh')
    expect(view.lead).toBe('Knee Rebuild has moved to knee.shawnpillow.com. Set it up there instead: open knee.shawnpillow.com in Safari, then Share, Add to Home Screen.')
    expect(view.steps).toEqual([])
    expect(view.showExport).toBe(false)
    expect(view.link.href).toBe(HOME_URL)
  })

  it('a phone in first run that already holds rows is never told to leave them: it finishes setup here first, and Export comes after', () => {
    const view = movedView(HOME_HOST, 'data-without-settings')
    expect(view.lead).toBe('Knee Rebuild has moved to knee.shawnpillow.com. This phone already holds part of a log: finish setting up here first, and this note will then show how to carry it across.')
    expect(view.lead).not.toMatch(/instead/)
    expect(view.steps).toEqual([])
    // First run has no way to Settings, so there is no Export to offer yet.
    expect(view.showExport).toBe(false)
  })

  it('the steps keep one writer and the old log until the new app shows it', () => {
    const steps = movedView(HOME_HOST, 'onboarded').steps
    expect(steps.join(' ')).toMatch(/log only in the new app/)
    // Export comes after the last session on the old icon, and nothing is deleted before the check.
    expect(steps[0]).toMatch(/^After your last session here/)
    expect(steps.findIndex((s) => s.startsWith('Check that'))).toBeLessThan(steps.findIndex((s) => s.includes('Delete this icon')))
  })

  it('the import named in the steps is the one first run offers on its first screen (e2e/firstRun.spec.ts imports a file there)', async () => {
    const { IMPORT_NOTE } = await import('./Welcome.helpers.ts')
    expect(IMPORT_NOTE).toMatch(/Export JSON/)
    expect(movedView(HOME_HOST, 'onboarded').steps[2]).toMatch(/first screen/)
  })
})

describe('HIDDEN_ON: never above logging (the gym rule)', () => {
  it('the session runner, the morning check and the run logger', () => {
    expect([...HIDDEN_ON].sort()).toEqual(['morning', 'run', 'session'])
  })
})
