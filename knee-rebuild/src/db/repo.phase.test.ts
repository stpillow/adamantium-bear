import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { program } from '../program/program.ts'
import { parseBackup, backupText } from '../rules/backup.ts'
import type { Settings, Workout } from '../schema/index.ts'
import { exportBackup, readStored, replaceAll } from './backup.ts'
import { db } from './db.ts'
import { PHASE_UNDO_ID, defaultSettings, ensureLocations, ensureSettings, getAddedSlots, getPhaseUndo, getSettings, resetAll, saveAddedSlot, saveAdvance, savePhaseBack, saveSettings } from './repo.ts'

// The phase advance and its undo: the phase and the undo record are written together, or not at all.

const TODAY = '2026-11-22'

beforeEach(async () => {
  await db.delete({ disableAutoOpen: false })
  await ensureSettings(defaultSettings(program))
  await ensureLocations(program, '2026-11-02')
})

async function stored(): Promise<Settings> {
  const settings = await getSettings()
  if (!settings) throw new Error('no settings')
  return settings
}
const next = async (): Promise<Settings> => ({ ...(await stored()), currentPhase: 2, phaseEnteredWeek: 4 })
const settingsKeys = async () => Object.keys((await db.settings.get('settings')) ?? {}).sort()
const workout = (status: Workout['status']): Workout => ({ id: `w-${status}`, date: '2026-11-24', templateId: 'p2-a', phase: 2, week: 4, isDeload: false, status })

describe('advancing and going back', () => {
  it('writes the phase and the undo together, with no new key on the settings row', async () => {
    const before = await settingsKeys()
    await saveAdvance(await next(), TODAY, program)
    expect(await stored()).toMatchObject({ currentPhase: 2, phaseEnteredWeek: 4 })
    expect(await settingsKeys()).toEqual(before)
    expect(await getPhaseUndo()).toEqual({ fromPhase: 1, fromEnteredWeek: 1, toPhase: 2, toEnteredWeek: 4, startDate: (await stored()).startDate, advancedOn: TODAY, carriedSlotIds: [] })
  })

  it('a stale screen keeps the settings saved since, and a second advance is refused', async () => {
    const asked = await next()
    await saveSettings({ ...(await stored()), restTimerSeconds: 90 })
    await saveAdvance(asked, TODAY, program)
    expect(await stored()).toMatchObject({ currentPhase: 2, restTimerSeconds: 90 })
    const record = await getPhaseUndo()
    await expect(saveAdvance(asked, '2026-11-23', program)).rejects.toThrow('the phase on this phone has already changed')
    expect(await getPhaseUndo()).toEqual(record)
  })

  it('goes back to the phase and week left, removes the record, and can’t be done twice', async () => {
    const before = await stored()
    await saveAdvance(await next(), TODAY, program)
    expect(await savePhaseBack()).toEqual(before)
    expect(await stored()).toEqual(before)
    expect(await getPhaseUndo()).toBeNull()
    await expect(savePhaseBack()).rejects.toThrow()
  })

  it('a refused undo writes nothing', async () => {
    await saveAdvance(await next(), TODAY, program)
    await db.workouts.put(workout('in-progress'))
    const record = await getPhaseUndo()
    await expect(savePhaseBack()).rejects.toThrow('a session of the new phase has started')
    expect((await stored()).currentPhase).toBe(2)
    expect(await getPhaseUndo()).toEqual(record)
  })

  it('Reset and an import clear the record, and a backup carries no trace of it', async () => {
    await saveAdvance(await next(), TODAY, program)
    expect(JSON.stringify(await readStored())).not.toContain('phase-undo')
    expect(JSON.stringify(await readStored())).not.toContain('advancedOn')
    const read = parseBackup(backupText((await exportBackup('2026-11-22T20:00:00.000Z')).backup))
    if (!read.ok) throw new Error('backup unreadable')
    await replaceAll(read.backup, program, TODAY)
    expect(await getPhaseUndo()).toBeNull()

    await saveSettings({ ...(await stored()), currentPhase: 1, phaseEnteredWeek: 1 })
    await saveAdvance(await next(), TODAY, program)
    await resetAll()
    expect(await getPhaseUndo()).toBeNull()
  })

  it('an unreadable record reads as none, and the settings still read', async () => {
    await db.settings.put({ id: PHASE_UNDO_ID, fromPhase: 'x' } as never)
    expect(await getPhaseUndo()).toBeNull()
    expect((await stored()).currentPhase).toBe(1)
  })
})

describe('added exercises at an advance', () => {
  const add = (id: string, templateId: string, exerciseId: string) => saveAddedSlot({ id, templateId, exerciseId, sets: 3, repsMin: 10, repsMax: 12, addedOn: '2026-11-04' }, program)
  const ids = async () => (await getAddedSlots()).map((a) => `${a.templateId} ${a.id}`).sort()

  it('writes the carried rows and their ids, and going back removes exactly those', async () => {
    await add('added-curl', 'p1-a', 'db-curl')
    const result = await saveAdvance(await next(), TODAY, program)
    expect(result.carried).toEqual([{ letter: 'A', exerciseId: 'db-curl' }])
    expect(await ids()).toEqual(['p1-a added-curl', 'p2-a added-curl-p2'])
    expect((await getPhaseUndo())?.carriedSlotIds).toEqual(['added-curl-p2'])

    await add('added-own', 'p2-a', 'lateral-raise')
    await savePhaseBack()
    expect(await ids()).toEqual(['p1-a added-curl', 'p2-a added-own'])

    await saveAdvance(await next(), TODAY, program)
    expect(await ids()).toEqual(['p1-a added-curl', 'p2-a added-curl-p2', 'p2-a added-own'])
  })

  it('a refused advance writes no row', async () => {
    await add('added-curl', 'p1-a', 'db-curl')
    await expect(saveAdvance({ ...(await stored()), currentPhase: 3 }, TODAY, program)).rejects.toThrow('the phase on this phone has already changed')
    expect(await ids()).toEqual(['p1-a added-curl'])
    expect(await getPhaseUndo()).toBeNull()
  })
})
