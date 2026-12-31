import { describe, expect, it } from 'vitest'
import { attachChecks } from '../rules/history.ts'
import type { Run, SetLog, Workout } from '../schema/index.ts'
import { bestSetWords, bestSetsView, fitnessFormNumbers, fitnessFormView, signedNumber, sinceWords } from './Progress.helpers.ts'

/*
 * Batch G on Progress (PROGRAM-QUESTIONS 243, 244): the picked exercise's best sets, and fitness,
 * fatigue and form under the training-load warning. Both are new views beside `progressView`, so
 * the full-mode snapshot (fullMode.snapshot.test.ts) is untouched by them.
 */

const workout = (id: string, date: string, status: Workout['status'] = 'finished'): Workout => ({ id, date, templateId: 'p2-b', phase: 2, week: 5, isDeload: false, status })
const set = (workoutId: string, side: SetLog['side'], n: number, load: number, reps: number, over: Partial<SetLog> = {}): SetLog => ({
  id: `${workoutId}-${side}-${n}`,
  workoutId,
  slotId: 'p2b-1',
  exerciseId: 'bulgarian-split-squat',
  setNumber: n,
  side,
  load,
  loadUnit: 'lb',
  reps,
  painDuring: 1,
  stopped: false,
  ...over,
})
const run = (id: string, date: string, minutes: number, rpe: number): Run => ({ id, date, type: 'easy', miles: 3, minutes, effort: 'moderate', rpe, maxPain: 1, strides: false, tempo: false })
const row = { id: 'bulgarian-split-squat' }

/** A run a day, `from` to `to`, each `minutes` long at RPE 5. */
function dailyRuns(prefix: string, from: string, to: string, minutes: number): Run[] {
  const out: Run[] = []
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10)
    out.push(run(`${prefix}-${date}`, date, minutes, 5))
  }
  return out
}

describe('best sets under the load chart (PROGRAM-QUESTIONS 243)', () => {
  it('one line per side, injured first, each with its day and how long it has stood', () => {
    const records = attachChecks(
      [workout('w1', '2026-12-01'), workout('w2', '2026-12-08')],
      [set('w1', 'right', 1, 20, 8), set('w1', 'left', 1, 30, 8), set('w2', 'right', 1, 25, 8), set('w2', 'left', 1, 30, 7)],
      [],
    )
    const view = bestSetsView({ records, row, exercise: null, injuredSide: 'right' })
    expect(view.lines).toEqual(['Right (injured): 25 lb × 8 · Tuesday Dec 8 · the latest session', 'Left: 30 lb × 8 · Tuesday Dec 1 · 1 session since'])
    expect(view.note).toBe('The best finished set on each side at the setup the latest session used. A record, not a target: the program sets the load.')
    // The injured side leads whichever it is.
    expect(bestSetsView({ records, row, exercise: null, injuredSide: 'left' }).lines[0]).toMatch(/^Left \(injured\): /)
  })

  it('a two-leg exercise gets one line', () => {
    const records = attachChecks([workout('w1', '2026-12-01')], [set('w1', 'both', 1, 100, 12)], [])
    const view = bestSetsView({ records, row, exercise: null, injuredSide: 'right' })
    expect(view.lines).toEqual(['Best set: 100 lb × 12 · Tuesday Dec 1 · the only session so far'])
    expect(view.note).toBe('The best finished set at the setup the latest session used. A record, not a target: the program sets the load.')
  })

  it('says the setup, counts without a load, and seconds', () => {
    expect(bestSetWords(set('w', 'right', 1, 20, 10, { heightIn: 8 }), null)).toBe('20 lb × 10, 8 in. step')
    expect(bestSetWords(set('w', 'both', 1, 40, 12, { rangeStopDeg: 30 }), null)).toBe('40 lb × 12, to 30°')
    expect(bestSetWords(set('w', 'both', 1, 0, 6, { stage: 1 }), { stages: ['Eccentric only', 'Full'] })).toBe('6 reps, Full')
    expect(bestSetWords(set('w', 'both', 1, 0, 1), null)).toBe('1 rep')
    const { reps: _reps, ...timed } = set('w', 'both', 1, 0, 1)
    expect(bestSetWords({ ...timed, seconds: 45 }, null)).toBe('45 s')
    expect(bestSetWords({ ...timed, seconds: 45, load: 20 }, null)).toBe('20 lb × 45 s')
  })

  it('counts the sessions since in words', () => {
    expect(sinceWords({ sessions: 1, since: 0 })).toBe('the only session so far')
    expect(sinceWords({ sessions: 4, since: 0 })).toBe('the latest session')
    expect(sinceWords({ sessions: 4, since: 1 })).toBe('1 session since')
    expect(sinceWords({ sessions: 4, since: 3 })).toBe('3 sessions since')
  })

  it('on an assisted exercise less help is the best, and the note says so', () => {
    const records = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [set('w1', 'both', 1, 60, 8), set('w2', 'both', 1, 40, 6)], [])
    const view = bestSetsView({ records, row, exercise: { loadDirection: 'down' }, injuredSide: 'right' })
    expect(view.lines).toEqual(['Best set: 40 lb × 6 · Tuesday Dec 8 · the latest session'])
    expect(view.note).toMatch(/The load is the assist, so less of it is the better set\.$/)
  })

  it('is empty with nothing finished: no line, no note', () => {
    const records = attachChecks([workout('w1', '2026-12-01')], [set('w1', 'both', 1, 100, 3, { stopped: true, stopReason: 'pain' })], [])
    expect(bestSetsView({ records, row, exercise: null, injuredSide: 'right' })).toEqual({ lines: [], note: null })
    expect(bestSetsView({ records: [], row, exercise: null, injuredSide: 'right' })).toEqual({ lines: [], note: null })
  })

  it('never words a record as something to beat', () => {
    const records = attachChecks([workout('w1', '2026-12-01'), workout('w2', '2026-12-08')], [set('w1', 'right', 1, 20, 8), set('w2', 'right', 1, 25, 8)], [])
    const view = bestSetsView({ records, row, exercise: null, injuredSide: 'right' })
    for (const text of [view.note ?? '', ...view.lines]) expect(text).not.toMatch(/\bPR\b|personal record|beat|new best|congrat|nice|great|streak|goal|max\b/i)
  })
})

describe('fitness, fatigue and form in words (PROGRAM-QUESTIONS 244)', () => {
  const today = '2026-12-15'

  it('prints a signed form with a true minus', () => {
    expect(signedNumber(44.6)).toBe('+45')
    expect(signedNumber(-1100.2)).toBe('−1,100')
    expect(signedNumber(0.4)).toBe('0')
    expect(signedNumber(-0.4)).toBe('0')
    expect(fitnessFormNumbers({ fitness: 1310.2, fatigue: 1420, form: -109.8 })).toBe('fitness 1,310 · fatigue 1,420 · form −110')
  })

  it('steady training reads level, and says it changes nothing', () => {
    // 20 minutes at RPE 5 every day is a load of 100 a day, 700 a week.
    const view = fitnessFormView({ records: [], runs: dailyRuns('r', '2026-09-01', '2026-12-14', 20), today })
    expect(view.mark).toBe('– Level')
    expect(view.text).toBe(
      'Fitness 700 · fatigue 700 · form 0, each a week at that rate, through yesterday. The last week or so is about level with your six-week rate. A description only: no session or run changes because of it.',
    )
    expect(view.trend).toHaveLength(5)
    expect(view.trend[0]).toBe('Through Monday Dec 7: fitness 700 · fatigue 700 · form 0')
  })

  it('a harder week reads above with a negative form; a quiet one reads below with a positive form', () => {
    const base = dailyRuns('b', '2026-10-01', '2026-12-07', 20)
    const above = fitnessFormView({ records: [], runs: [...base, ...dailyRuns('h', '2026-12-08', '2026-12-14', 40)], today })
    expect(above.mark).toBe('↑ Above')
    expect(above.text).toMatch(/form −\d/)
    expect(above.text).toMatch(/has run above your six-week rate/)
    const below = fitnessFormView({ records: [], runs: base, today })
    expect(below.mark).toBe('↓ Below')
    expect(below.text).toMatch(/form \+\d/)
    expect(below.text).toMatch(/has run below your six-week rate/)
  })

  it('says when it starts while the history is short, and that nothing is logged when nothing is', () => {
    const view = fitnessFormView({ records: [], runs: dailyRuns('r', '2026-11-20', '2026-12-14', 20), today })
    expect(view).toEqual({ mark: null, text: 'Not yet: the long rate needs 42 days of history. It starts Friday Jan 1.', trend: [] })
    expect(fitnessFormView({ records: [], runs: [], today })).toEqual({ mark: null, text: 'Nothing logged yet. Fitness, fatigue and form start 42 days after the first session or run.', trend: [] })
  })

  it('with history but no counted load there is nothing to smooth', () => {
    // A finished lift with no RPE and no minutes has no training load.
    const records = attachChecks([workout('w1', '2026-10-01'), workout('w2', '2026-12-10')], [], [])
    expect(fitnessFormView({ records, runs: [], today })).toEqual({ mark: null, text: 'No training load is counted yet, so there is nothing to smooth.', trend: [] })
  })

  it('the trend lists only the weeks that can show', () => {
    // First run Oct 20: 42 days back on Dec 1, so today, Dec 8 and Dec 1 show: two earlier lines.
    const view = fitnessFormView({ records: [], runs: dailyRuns('r', '2026-10-20', '2026-12-14', 20), today })
    expect(view.trend).toEqual(['Through Monday Dec 7: fitness 700 · fatigue 700 · form 0', 'Through Monday Nov 30: fitness 700 · fatigue 700 · form 0'])
  })

  it('never words a target or a verdict on the knee', () => {
    const runs = [...dailyRuns('b', '2026-10-01', '2026-12-07', 20), ...dailyRuns('h', '2026-12-08', '2026-12-14', 60)]
    const view = fitnessFormView({ records: [], runs, today })
    for (const text of [view.mark ?? '', view.text, ...view.trend]) expect(text).not.toMatch(/optimal|risk|danger|should|aim|target|goal|fresh|overtrain|ready|peak/i)
  })
})
