import type { IsoDate, Workout } from '../schema/index.ts'

/**
 * Whether a finished or ended session may be opened again. Only today's: an open session is read by
 * no rule, so reopening an older one and forgetting it would drop it from the next prescription. A
 * session of an earlier phase stays closed after an advance (PROGRAM-QUESTIONS 117), and a red-flag
 * day (`stopped`) starts and resumes nothing.
 */
export function mayCarryOn(input: { workout: Pick<Workout, 'date' | 'phase' | 'status'>; today: IsoDate; currentPhase: number; stopped: boolean }): boolean {
  const { workout, today, currentPhase, stopped } = input
  const over = workout.status === 'finished' || workout.status === 'abandoned'
  return over && workout.date === today && workout.phase === currentPhase && !stopped
}
