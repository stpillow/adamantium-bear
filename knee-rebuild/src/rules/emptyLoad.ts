import type { Exercise, SetLog } from '../schema/index.ts'

/** A plate-loaded lift: with no plates on it, the Smith bar or the sled is still a set, logged as 0 lb. */
export function takesEmpty(exercise: Pick<Exercise, 'loadType'>): boolean {
  return exercise.loadType === 'smith-plates' || exercise.loadType === 'plates'
}

/** Whether "empty" is answered for this slot: tapped on the card, or already logged at 0 this session, so set 2 and the other side don't ask again. */
export function emptyAnswered(exercise: Pick<Exercise, 'id' | 'loadType'>, slotSets: readonly Pick<SetLog, 'exerciseId' | 'load'>[], tapped: boolean): boolean {
  return takesEmpty(exercise) && (tapped || slotSets.some((s) => s.exerciseId === exercise.id && s.load === 0))
}
