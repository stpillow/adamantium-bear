import { describe, expect, it } from 'vitest'
import { asksPainAgain, painAgainLabel, painWrittenWords } from './DoneBar.helpers.ts'

const base = { painPerSet: false, editing: false, stopping: false, lastOpen: true, loggedOfExercise: 2, pain: 1 }

describe('asksPainAgain', () => {
  it('asks on the last open set of an exercise rated once, with sets logged', () => {
    expect(asksPainAgain(base)).toBe(true)
    expect(asksPainAgain({ ...base, pain: 0 })).toBe(true)
  })

  it('does not ask when any one condition fails', () => {
    for (const patch of [{ painPerSet: true }, { editing: true }, { stopping: true }, { lastOpen: false }, { loggedOfExercise: 0 }, { pain: null }]) {
      expect(asksPainAgain({ ...base, ...patch }), JSON.stringify(patch)).toBe(false)
    }
  })
})

describe('the words', () => {
  it('asks, and says what was written', () => {
    expect(painAgainLabel(1)).toBe('Worst pain still 1? Change it')
    expect(painWrittenWords(5, 3)).toBe('Pain 5 written to all 3 sets logged.')
    expect(painWrittenWords(5, 1)).toBe('Pain 5 written to the set logged.')
  })
})
