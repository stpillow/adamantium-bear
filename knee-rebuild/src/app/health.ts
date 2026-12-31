import type { AuthorizationOptions, QueryAggregatedOptions, QueryOptions, QueryWorkoutsOptions } from '@capgo/capacitor-health'
import type { HealthWorkout } from '../rules/healthImport.ts'

/*
 * The iPhone app's reads from Apple Health (PROGRAM-QUESTIONS 293), made only on a tap. Nothing is
 * ever written to Health: every permission asked for is a read, and this is the only file that
 * touches the plugin (health.guard.test.ts holds both). What a workout becomes is
 * src/rules/healthImport.ts's call.
 */

/** Only names the plugin has: it ignores one it doesn't know, silently, and answers with less. */
type Known<T, O extends { [K in keyof O]: K extends keyof T ? T[K] : never }> = O

type ReadType = 'workouts' | 'distance' | 'heartRate' | 'vo2Max'
interface Span {
  startDate: string
  endDate: string
}

/** The slice of @capgo/capacitor-health this uses; a stand-in in tests. */
export interface HealthSource {
  isAvailable(): Promise<{ available: boolean }>
  requestAuthorization(options: Known<AuthorizationOptions, { read: ReadType[]; write: [] }>): Promise<unknown>
  queryWorkouts(options: Known<QueryWorkoutsOptions, Span & { limit: number }>): Promise<{ workouts: HealthWorkout[] }>
  queryAggregated(options: Known<QueryAggregatedOptions, Span & { dataType: 'heartRate'; bucket: 'week'; aggregation: ('average' | 'max')[] }>): Promise<{ samples: { values?: { average?: number; max?: number } }[] }>
  readSamples(options: Known<QueryOptions, Span & { dataType: 'vo2Max'; limit: number; ascending: boolean }>): Promise<{ samples: { value: number; startDate: string }[] }>
}

/** More than two weeks of workouts for anyone; the plugin stops at 100 unless told. */
const WORKOUT_LIMIT = 500

/**
 * iOS never says whether a read was allowed: a refusal looks like an empty Health. So nothing here
 * reports one, and the screens say where to look instead.
 */
export function healthReader(load: () => Promise<{ health: HealthSource }>) {
  // Handed back inside an object, never bare: see appleHealth below.
  async function asked(read: ReadType[]): Promise<{ health: HealthSource }> {
    const { health } = await load()
    if (!(await health.isAvailable()).available) throw new Error('this device has no Apple Health')
    // iOS shows its sheet only for what it hasn't asked about yet.
    await health.requestAuthorization({ read, write: [] })
    return { health }
  }
  return {
    async workouts(span: Span): Promise<HealthWorkout[]> {
      const { health } = await asked(['workouts', 'distance', 'heartRate'])
      return (await health.queryWorkouts({ ...span, limit: WORKOUT_LIMIT })).workouts
    },
    /** Health's own average and max over a workout's time; null when it has none or won't say: heart rate never holds a run up. */
    async heartRate(span: Span): Promise<{ average?: number; max?: number } | null> {
      try {
        const { health } = await load()
        // The plugin cuts days at midnight; one "week" from the first day keeps a late run in one piece.
        const { samples } = await health.queryAggregated({ ...span, dataType: 'heartRate', bucket: 'week', aggregation: ['average', 'max'] })
        return samples[0]?.values ?? null
      } catch {
        return null
      }
    },
    /** The newest VO2 max estimate in the span, as Health holds it; null with none. */
    async vo2(span: Span): Promise<{ value: number; at: string } | null> {
      const { health } = await asked(['vo2Max'])
      const { samples } = await health.readSamples({ ...span, dataType: 'vo2Max', limit: 1, ascending: false })
      const newest = samples[0]
      return newest ? { value: newest.value, at: newest.startDate } : null
    },
  }
}

/** Null in the web app, which ships none of it. */
export const appleHealth = import.meta.env.MODE === 'ios'
  ? // The plugin stays inside an object: it is a proxy that answers to any name, `then` included, so awaiting it bare never settles.
    healthReader(async () => ({ health: (await import('@capgo/capacitor-health')).Health }))
  : null
