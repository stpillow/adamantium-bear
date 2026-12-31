import type { SetLog } from '../schema/index.ts'

/**
 * A stop tapped before the first rep is stored as a stopped set of 0, so the slot is closed and the
 * reading hears the reason, but no work is counted.
 */
export function nothingDone(set: Pick<SetLog, 'stopped'> & Partial<Pick<SetLog, 'reps' | 'seconds'>>): boolean {
  return set.stopped && (set.reps ?? set.seconds) === 0
}
