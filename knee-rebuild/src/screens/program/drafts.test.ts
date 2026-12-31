import { beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_DRAFT, forgetSlotDrafts, keepRemovedAdded, keepSlotDraft, removedAddedDraft, slotDraft } from './drafts.ts'

describe('slot drafts: what a slot card holds between visits', () => {
  beforeEach(() => forgetSlotDrafts())

  it('starts empty for every slot', () => {
    expect(slotDraft('p1a-1')).toEqual(EMPTY_DRAFT)
    expect(EMPTY_DRAFT).toEqual({ newCue: '', standing: null, removed: null })
  })

  it('keeps each part per slot, so a card mounted again (the program.md view, another tab) finds what it held', () => {
    keepSlotDraft('p1a-1', 'newCue', 'Knees track over the second toe')
    keepSlotDraft('p1a-1', 'standing', 'A cue runs to 200 characters; this one is 230. Cue 1 is kept as it was until it fits.')
    keepSlotDraft('p1a-2', 'newCue', 'Slow down')
    const removed = { kind: 'substitution' as const, index: 1, value: 'smith-box-squat', words: 'Removed Smith machine box squat from the substitutions.' }
    keepSlotDraft('p1a-3', 'removed', removed)
    expect(slotDraft('p1a-1')).toEqual({ newCue: 'Knees track over the second toe', standing: 'A cue runs to 200 characters; this one is 230. Cue 1 is kept as it was until it fits.', removed: null })
    expect(slotDraft('p1a-2')).toEqual({ newCue: 'Slow down', standing: null, removed: null })
    expect(slotDraft('p1a-3')).toEqual({ newCue: '', standing: null, removed })
    expect(slotDraft('p1b-1')).toEqual(EMPTY_DRAFT)
  })

  it('lets go of a slot once it holds nothing, and of every slot at once', () => {
    keepSlotDraft('p1a-1', 'newCue', 'x')
    keepSlotDraft('p1a-1', 'newCue', '')
    expect(slotDraft('p1a-1')).toEqual(EMPTY_DRAFT)
    keepSlotDraft('p1a-1', 'removed', { kind: 'cue', index: 0, value: 'Feet high', words: 'Removed the cue “Feet high”.' })
    keepSlotDraft('p1a-1', 'removed', null)
    expect(slotDraft('p1a-1')).toEqual(EMPTY_DRAFT)
    keepSlotDraft('p1a-2', 'newCue', 'y')
    forgetSlotDrafts()
    expect(slotDraft('p1a-2')).toEqual(EMPTY_DRAFT)
  })

  it('keeps the last added exercise taken off a session, per session, until it is let go or everything is replaced', () => {
    const removed = { row: { id: 'added-k1', templateId: 'p1-a', exerciseId: 'db-curl', sets: 4, repsMin: 8, repsMax: 12, addedOn: '2026-11-03' }, index: 0, words: 'Removed Dumbbell curl from Session A.' }
    keepRemovedAdded('p1-a', removed)
    expect(removedAddedDraft('p1-a')).toEqual(removed)
    expect(removedAddedDraft('p1-b')).toBeNull()
    keepRemovedAdded('p1-a', null)
    expect(removedAddedDraft('p1-a')).toBeNull()
    keepRemovedAdded('p1-a', removed)
    forgetSlotDrafts()
    expect(removedAddedDraft('p1-a')).toBeNull()
  })
})
