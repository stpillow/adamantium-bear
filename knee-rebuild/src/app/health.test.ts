import { describe, expect, it, vi } from 'vitest'
import { appleHealth, healthReader, type HealthSource } from './health.ts'

const span = { startDate: '2026-12-20T00:00:00.000Z', endDate: '2026-12-22T00:00:00.000Z' }
function reader(patch: Partial<HealthSource> = {}) {
  const health = {
    isAvailable: vi.fn(async () => ({ available: true })),
    requestAuthorization: vi.fn(async () => ({})),
    queryWorkouts: vi.fn(async () => ({ workouts: [] })),
    queryAggregated: vi.fn(async () => ({ samples: [] })),
    readSamples: vi.fn(async () => ({ samples: [] })),
    ...patch,
  }
  // The real plugin is a proxy that answers to any name, `then` included: awaited bare, it never settles.
  const plugin = new Proxy(health, { get: (target, name) => (name === 'then' ? () => undefined : Reflect.get(target, name)) })
  return { health, read: healthReader(async () => ({ health: plugin })) }
}

describe('healthReader', () => {
  it('is absent from the web app', () => {
    expect(appleHealth).toBeNull()
  })

  it('asks to read what a run needs, and to write nothing, before it reads', async () => {
    const { health, read } = reader()
    await read.workouts(span)
    expect(health.requestAuthorization).toHaveBeenCalledWith({ read: ['workouts', 'distance', 'heartRate'], write: [] })
    expect(health.queryWorkouts).toHaveBeenCalledWith({ ...span, limit: 500 })
  })

  it('says so when the device has no Health, and asks for nothing', async () => {
    const { health, read } = reader({ isAvailable: async () => ({ available: false }) })
    await expect(read.workouts(span)).rejects.toThrow('no Apple Health')
    expect(health.requestAuthorization).not.toHaveBeenCalled()
  })

  it('heart rate is Health’s average and max over the workout; none or a failure is null', async () => {
    const some = reader({ queryAggregated: vi.fn(async () => ({ samples: [{ values: { average: 150.2, max: 171 } }] })) })
    expect(await some.read.heartRate(span)).toEqual({ average: 150.2, max: 171 })
    // `aggregation`, singular: the plugin ignores a name it doesn't know and leaves the max out.
    expect(some.health.queryAggregated).toHaveBeenCalledWith({ ...span, dataType: 'heartRate', bucket: 'week', aggregation: ['average', 'max'] })
    expect(await reader().read.heartRate(span)).toBeNull()
    const broken = reader({ queryAggregated: async () => Promise.reject(new Error('locked')) })
    expect(await broken.read.heartRate(span)).toBeNull()
  })

  it('VO2 max asks for that alone and returns the newest estimate', async () => {
    const { health, read } = reader({ readSamples: vi.fn(async () => ({ samples: [{ value: 44.3, startDate: '2026-12-20T12:00:00.000Z' }] })) })
    expect(await read.vo2(span)).toEqual({ value: 44.3, at: '2026-12-20T12:00:00.000Z' })
    expect(health.requestAuthorization).toHaveBeenCalledWith({ read: ['vo2Max'], write: [] })
    expect(health.readSamples).toHaveBeenCalledWith({ ...span, dataType: 'vo2Max', limit: 1, ascending: false })
    expect(await reader().read.vo2(span)).toBeNull()
  })
})
