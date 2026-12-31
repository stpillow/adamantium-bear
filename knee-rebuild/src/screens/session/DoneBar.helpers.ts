/*
 * The Done bar's pain question. Pain rated once for an exercise is set before the first set, so a
 * knee that got sore later would read as it did at the start unless the last set asks again.
 */

/** Asked on the last open set of an exercise rated once, with a set already logged. Done answers yes. */
export function asksPainAgain(input: { painPerSet: boolean; editing: boolean; stopping: boolean; lastOpen: boolean; loggedOfExercise: number; pain: number | null }): boolean {
  return !input.painPerSet && !input.editing && !input.stopping && input.lastOpen && input.loggedOfExercise > 0 && input.pain !== null
}

export function painAgainLabel(pain: number): string {
  return `Worst pain still ${pain}? Change it`
}

export function painWrittenWords(value: number, count: number): string {
  return count === 1 ? `Pain ${value} written to the set logged.` : `Pain ${value} written to all ${count} sets logged.`
}
