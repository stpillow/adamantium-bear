import { describe, expect, it } from 'vitest'
import { WINDOW_MAX, WINDOW_MIN, cleanWindow, fitToWindow, isUpperBody, minutesOf, setWorkSeconds, type WindowSlot } from './fitWindow.ts'
import { Pattern } from '../schema/index.ts'

const REST = 60
// 3 sets of 10 reps: 3 × (10 × 4 + 20) = 180 s of work + 3 × 60 s rest = 360 s = 6 min.
const lift = (slotId: string, over: Partial<WindowSlot> = {}): WindowSlot => ({
  slotId,
  added: false,
  optional: false,
  logged: false,
  upper: false,
  sides: [{ sets: 3, repsTarget: 10, repUnit: 'reps' }],
  ...over,
})

describe('the estimate', () => {
  it('counts a rep as 4 s, 20 s to set up and log each set, and the rest after every set', () => {
    const fit = fitToWindow([lift('a')], null, REST, 0)
    expect(fit.fullMinutes).toBe(6)
    expect(fit.keptMinutes).toBe(6)
  })

  it('counts both sides of a one-leg exercise, seconds as seconds and minutes as minutes', () => {
    const both = lift('a', { sides: [{ sets: 2, repsTarget: 10, repUnit: 'reps' }, { sets: 2, repsTarget: 10, repUnit: 'reps' }] })
    expect(fitToWindow([both], null, REST, 0).fullMinutes).toBe(8)
    const hold = lift('b', { sides: [{ sets: 2, repsTarget: 30, repUnit: 'seconds' }] })
    expect(fitToWindow([hold], null, 30, 0).fullMinutes).toBe(3)
    const bike = lift('c', { sides: [{ sets: 1, repsTarget: 5, repUnit: 'minutes' }] })
    expect(fitToWindow([bike], null, REST, 0).fullMinutes).toBe(7)
  })

  it('counts a superset’s rests once per round, not once per member', () => {
    const pair = [lift('a', { groupId: 'g' }), lift('b', { groupId: 'g' })]
    // 2 × 180 s work + 3 rounds × 60 s = 540 s = 9 min; apart they would be 12.
    expect(fitToWindow(pair, null, REST, 0).fullMinutes).toBe(9)
  })

  it('one set’s work, by its unit: 4 s a rep, seconds as seconds, minutes as minutes, 2 s a yard or step, and 20 s to set up', () => {
    expect(setWorkSeconds({ repsTarget: 10, repUnit: 'reps' })).toBe(60)
    expect(setWorkSeconds({ repsTarget: 30, repUnit: 'seconds' })).toBe(50)
    expect(setWorkSeconds({ repsTarget: 5, repUnit: 'minutes' })).toBe(320)
    expect(setWorkSeconds({ repsTarget: 20, repUnit: 'yards' })).toBe(60)
    expect(setWorkSeconds({ repsTarget: 20, repUnit: 'steps' })).toBe(60)
  })

  it('rounds minutes up', () => {
    expect(minutesOf(60)).toBe(1)
    expect(minutesOf(61)).toBe(2)
  })
})

describe('fitToWindow', () => {
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => lift(id))

  it('keeps everything with no window, or one the session fits', () => {
    expect(fitToWindow(six, null, REST, 0)).toMatchObject({ dropped: [], keep: ['a', 'b', 'c', 'd', 'e', 'f'], fullMinutes: 36, fits: true })
    expect(fitToWindow(six, 36, REST, 0).dropped).toEqual([])
  })

  it('drops program.md’s own exercises from the end backwards until the rest fits', () => {
    const fit = fitToWindow(six, 20, REST, 0)
    expect(fit.keep).toEqual(['a', 'b', 'c'])
    expect(fit.dropped).toEqual(['f', 'e', 'd'])
    expect(fit.keptMinutes).toBe(18)
    expect(fit.fits).toBe(true)
  })

  it('drops what Shawn added first, then the optional ones, then the program’s own', () => {
    const slots = [lift('a'), lift('b', { optional: true }), lift('c'), lift('x', { added: true })]
    expect(fitToWindow(slots, 18, REST, 0).dropped).toEqual(['x'])
    expect(fitToWindow(slots, 12, REST, 0).dropped).toEqual(['x', 'b'])
    expect(fitToWindow(slots, 6, REST, 0).dropped).toEqual(['x', 'b', 'c'])
  })

  it('never drops the first exercise or one already logged, and says when that is already past the window', () => {
    const slots = [lift('a'), lift('b', { logged: true }), lift('c')]
    const fit = fitToWindow(slots, 5, REST, 0)
    expect(fit.keep).toEqual(['a', 'b'])
    expect(fit.dropped).toEqual(['c'])
    expect(fit.fits).toBe(false)
  })

  it('drops a superset whole, never one member', () => {
    const slots = [lift('a'), lift('b', { groupId: 'g' }), lift('c', { groupId: 'g' })]
    const fit = fitToWindow(slots, 8, REST, 0)
    expect(fit.dropped).toEqual(['b', 'c'])
    expect(fit.keep).toEqual(['a'])
  })

  it('keeps a superset that holds anything logged', () => {
    const slots = [lift('a'), lift('b', { groupId: 'g' }), lift('c', { groupId: 'g', logged: true })]
    expect(fitToWindow(slots, 8, REST, 0).dropped).toEqual([])
  })
})

describe('cleanWindow', () => {
  it('keeps whole minutes in range and treats anything else as the full session', () => {
    expect(cleanWindow(40)).toBe(40)
    expect(cleanWindow(40.4)).toBe(40)
    expect(cleanWindow(WINDOW_MIN)).toBe(WINDOW_MIN)
    expect(cleanWindow(WINDOW_MAX)).toBe(WINDOW_MAX)
    for (const bad of [WINDOW_MIN - 1, WINDOW_MAX + 1, NaN, Infinity, '40', null, undefined]) expect(cleanWindow(bad)).toBeNull()
  })
})

describe('more time than the session takes', () => {
  const own = ['a', 'b'].map((id) => lift(id)) // 6 min each: 12 min
  const extras = (ids: string[], over: Partial<WindowSlot> = {}) => ids.map((id) => lift(id, { extra: true, ...over }))

  it('adds from the front of the pool while the next one still fits, and counts only the session’s own as the full session', () => {
    const fit = fitToWindow([...own, ...extras(['x', 'y', 'z'])], 26, REST, 0)
    expect(fit.added).toEqual(['x', 'y'])
    expect(fit.keep).toEqual(['a', 'b', 'x', 'y'])
    expect(fit.fullMinutes).toBe(12)
    expect(fit.keptMinutes).toBe(24)
    expect(fit.dropped).toEqual([])
    expect(fit.fits).toBe(true)
  })

  it('skips one that is too long and takes a shorter one behind it, to use the time', () => {
    const long = lift('long', { extra: true, sides: [{ sets: 6, repsTarget: 20, repUnit: 'reps' }] })
    const fit = fitToWindow([...own, long, ...extras(['short'])], 20, REST, 0)
    expect(fit.added).toEqual(['short'])
  })

  it('adds nothing for the full session, for exactly the time it takes, or when the session had to be cut', () => {
    expect(fitToWindow([...own, ...extras(['x'])], null, REST, 0).added).toEqual([])
    expect(fitToWindow([...own, ...extras(['x'])], 12, REST, 0).added).toEqual([])
    expect(fitToWindow([...own, ...extras(['x'])], 8, REST, 0)).toMatchObject({ added: [], dropped: ['b'] })
  })

  it('never adds more than the most extras take, nor one the gym can’t run', () => {
    const many = extras(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8'])
    expect(fitToWindow([...own, ...many], 120, REST, 0).added).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6'])
    const gym = [lift('x', { extra: true, eligible: false }), lift('y', { extra: true })]
    expect(fitToWindow([...own, ...gym], 30, REST, 0).added).toEqual(['y'])
  })

  it('keeps an extra that is already logged, even where the minutes would not have added it', () => {
    // 12 min is a and b exactly, so no extra would have been added. Logged, y stays, and b goes to make room for it (PROGRAM-QUESTIONS 273).
    const fit = fitToWindow([...own, ...extras(['x']), lift('y', { extra: true, logged: true })], 12, REST, 0)
    expect(fit.added).toEqual(['y'])
    expect(fit.keep).toEqual(['a', 'y'])
  })
})

describe('a logged extra’s minutes count before the cut (PROGRAM-QUESTIONS 273)', () => {
  const own = ['a', 'b', 'c'].map((id) => lift(id)) // 6 min each: 18 min
  const loggedExtra = lift('y', { extra: true, logged: true }) // 6 min more

  it('the cut sees the logged extra: with 18 min, the session’s last exercise goes so that what is kept fits', () => {
    const fit = fitToWindow([...own, loggedExtra], 18, REST, 0)
    expect(fit.dropped).toEqual(['c'])
    expect(fit.keep).toEqual(['a', 'b', 'y'])
    expect(fit.added).toEqual(['y'])
    expect(fit.keptMinutes).toBe(18)
    expect(fit.fits).toBe(true)
  })

  it('it drops as many as the extra’s minutes take, from the end backwards, and never the first', () => {
    expect(fitToWindow([...own, loggedExtra], 12, REST, 0)).toMatchObject({ dropped: ['c', 'b'], keep: ['a', 'y'], keptMinutes: 12, fits: true })
    // 6 min: the first exercise and the logged extra are both kept, and that runs past the minutes.
    expect(fitToWindow([...own, loggedExtra], 6, REST, 0)).toMatchObject({ dropped: ['c', 'b'], keep: ['a', 'y'], keptMinutes: 12, fits: false })
  })

  it('with room for the session and the logged extra, nothing is dropped, and the pool is filled only into what is left', () => {
    const pool = ['x', 'z'].map((id) => lift(id, { extra: true }))
    expect(fitToWindow([...own, ...pool, loggedExtra], 24, REST, 0)).toMatchObject({ dropped: [], added: ['y'], keptMinutes: 24, fits: true })
    expect(fitToWindow([...own, ...pool, loggedExtra], 30, REST, 0)).toMatchObject({ dropped: [], added: ['x', 'y'], keptMinutes: 30, fits: true })
  })

  it('the full session’s figure is still the session’s own exercises, and no minutes given still keeps everything', () => {
    const fit = fitToWindow([...own, loggedExtra], null, REST, 0)
    expect(fit).toMatchObject({ dropped: [], keep: ['a', 'b', 'c', 'y'], fullMinutes: 18, keptMinutes: 24, fits: true })
  })

  it('an extra that is not logged changes nothing about the cut', () => {
    expect(fitToWindow([...own, lift('y', { extra: true })], 18, REST, 0)).toMatchObject({ dropped: [], keep: ['a', 'b', 'c'], added: [], keptMinutes: 18 })
  })
})

describe('door to door: the warm-up off the top (PROGRAM-QUESTIONS 166)', () => {
  const three = ['a', 'b', 'c'].map((id) => lift(id)) // 6 min each: 18 min

  it('with no warm-up, the minutes are the exercises’ own, as before', () => {
    const fit = fitToWindow(three, 20, REST, 0)
    expect(fit).toMatchObject({ keep: ['a', 'b', 'c'], dropped: [], fullMinutes: 18, keptMinutes: 18, warmUpMinutes: 0, warmUpPastWindow: false, firstPastWindow: false })
  })

  it('a 5-minute warm-up leaves 15 for the exercises: the third goes, and every figure counts the warm-up', () => {
    const fit = fitToWindow(three, 20, REST, 5)
    expect(fit.dropped).toEqual(['c'])
    expect(fit.keep).toEqual(['a', 'b'])
    expect(fit.fullMinutes).toBe(23)
    expect(fit.keptMinutes).toBe(17)
    expect(fit.fits).toBe(true)
    expect(fit.warmUpMinutes).toBe(5)
  })

  it('the full session counts the warm-up too', () => {
    expect(fitToWindow(three, null, REST, 10)).toMatchObject({ fullMinutes: 28, keptMinutes: 28, warmUpPastWindow: false, firstPastWindow: false })
  })

  it('with time to spare, extras are added only into what the warm-up leaves', () => {
    const pool = ['x', 'y', 'z'].map((id) => lift(id, { extra: true }))
    expect(fitToWindow([...three, ...pool], 30, REST, 0).added).toEqual(['x', 'y'])
    expect(fitToWindow([...three, ...pool], 30, REST, 5).added).toEqual(['x'])
    expect(fitToWindow([...three, ...pool], 30, REST, 5).keptMinutes).toBe(29)
  })

  it('a window no longer than the warm-up keeps the first exercise only, says it runs past, and is never empty or negative', () => {
    for (const [minutes, warm] of [[5, 5], [8, 10]] as const) {
      const fit = fitToWindow(three, minutes, REST, warm)
      expect(fit.keep).toEqual(['a'])
      expect(fit.dropped).toEqual(['c', 'b'])
      expect(fit.fits).toBe(false)
      expect(fit.warmUpPastWindow).toBe(true)
      expect(fit.firstPastWindow).toBe(true)
      expect(fit.keptMinutes).toBe(6 + warm)
    }
  })

  it('what the warm-up leaves shorter than the first exercise: only it stays, and that is said apart from the warm-up taking it all', () => {
    const fit = fitToWindow(three, 15, REST, 10) // 300 s left, the first takes 360
    expect(fit).toMatchObject({ keep: ['a'], fits: false, warmUpPastWindow: false, firstPastWindow: true })
    expect(fitToWindow(three, 15, REST, 0).firstPastWindow).toBe(false)
    expect(fitToWindow(three, 20, REST, 10)).toMatchObject({ keep: ['a'], fits: true, firstPastWindow: false }) // 600 s left
  })
})

describe('warm-up sets in the estimate (PROGRAM-QUESTIONS 167)', () => {
  it('each warm-up set is its reps at 4 s, 20 s to set up, and a full rest: 8 then 5 is 212 s at 60 s rest', () => {
    const ramped = [lift('a', { rampReps: [8, 5] }), lift('b'), lift('c')]
    expect(fitToWindow(ramped, null, REST, 0).fullMinutes).toBe(22) // 1080 + 212 = 1292 s
    expect(fitToWindow(ramped, null, REST, 5).fullMinutes).toBe(27)
    expect(fitToWindow([lift('a', { rampReps: [8, 5] })], null, 90, 0).fullMinutes).toBe(minutesOf(360 + 90 + 272))
  })

  it('an empty ramp counts nothing', () => {
    expect(fitToWindow([lift('a', { rampReps: [] })], null, REST, 0).fullMinutes).toBe(6)
  })

  it('a ramp can tip a slot out of the window', () => {
    const plain = [lift('a'), lift('b'), lift('c')]
    expect(fitToWindow(plain, 23, REST, 5).dropped).toEqual([])
    expect(fitToWindow([lift('a'), lift('b', { rampReps: [8, 5] }), lift('c')], 23, REST, 5).dropped).toEqual(['c'])
  })

  it('names the kept slots whose warm-up sets are counted, in session order, and not a dropped one', () => {
    const slots = [lift('a', { rampReps: [8, 5] }), lift('b'), lift('c', { rampReps: [8] })]
    expect(fitToWindow(slots, null, REST, 0).ramped).toEqual(['a', 'c'])
    expect(fitToWindow(slots, 15, REST, 0).ramped).toEqual(['a'])
  })

  it('counts a ramped extra the same way', () => {
    const own = [lift('a')]
    const plainX = fitToWindow([...own, lift('x', { extra: true })], 13, REST, 0)
    const rampedX = fitToWindow([...own, lift('x', { extra: true, rampReps: [8, 5] })], 13, REST, 0)
    expect(plainX.added).toEqual(['x'])
    expect(rampedX.added).toEqual([])
  })
})

describe('upper body before knee work (Shawn, Nov 17: "it should cut upper body before knee")', () => {
  // Every exercise here is 6 minutes at a 60 s rest, so each 6 minutes less drops one more.
  const knee = (id: string, over: Partial<WindowSlot> = {}) => lift(id, over)
  const upper = (id: string, over: Partial<WindowSlot> = {}) => lift(id, { upper: true, ...over })
  /** What is dropped, in the order it goes, as the minutes come down one exercise at a time from the full session. */
  const orderOf = (slots: readonly WindowSlot[]): string[] => fitToWindow(slots, 6, REST, 0).dropped

  it('upper body is a push or a pull, and nothing else: core, carries and every leg pattern count with the knee work', () => {
    const table: Record<Pattern, boolean> = {
      squat: false,
      quad: false,
      hinge: false,
      'single-leg': false,
      hamstring: false,
      hip: false,
      calf: false,
      balance: false,
      plyo: false,
      push: true,
      pull: true,
      core: false,
      carry: false,
      cardio: false,
    }
    for (const pattern of Pattern.options) expect(isUpperBody({ pattern }), pattern).toBe(table[pattern])
  })

  const cases: { name: string; slots: WindowSlot[]; order: string[] }[] = [
    {
      name: 'the upper-body exercises go first, from the last backwards, then the rest from the end backwards',
      slots: [knee('k1'), knee('k2'), upper('u1'), upper('u2'), knee('k3'), knee('k4')],
      order: ['u2', 'u1', 'k4', 'k3', 'k2'],
    },
    {
      name: 'upper-body work at the end of the session goes in the same order as before',
      slots: [knee('k1'), knee('k2'), upper('u1'), upper('u2')],
      order: ['u2', 'u1', 'k2'],
    },
    {
      name: 'upper-body work early in the session goes before knee work after it',
      slots: [knee('k1'), upper('u1'), knee('k2'), upper('u2'), knee('k3')],
      order: ['u2', 'u1', 'k3', 'k2'],
    },
    {
      name: 'the tiers stay above the split: an optional knee exercise goes before a required upper-body one',
      slots: [knee('k1'), upper('u1'), knee('ko', { optional: true }), knee('k2')],
      order: ['ko', 'u1', 'k2'],
    },
    {
      name: 'what he added goes first, its upper-body ones before its others; then the optional ones the same way; then program.md’s own',
      slots: [knee('k1'), upper('u1'), upper('uo', { optional: true }), knee('ko', { optional: true }), knee('k2'), knee('xa', { added: true }), upper('ua', { added: true }), knee('xb', { added: true })],
      order: ['ua', 'xb', 'xa', 'uo', 'ko', 'u1', 'k2'],
    },
    {
      name: 'a superset of upper-body exercises goes as one, before the knee work',
      slots: [knee('k1'), upper('u1', { groupId: 'g' }), upper('u2', { groupId: 'g' }), knee('k2')],
      order: ['u1', 'u2', 'k2'],
    },
    {
      name: 'a mixed superset is not upper body: it goes with the rest, in its place from the end',
      slots: [knee('k1'), upper('m1', { groupId: 'm' }), knee('m2', { groupId: 'm' }), upper('u1'), knee('k2')],
      order: ['u1', 'k2', 'm1', 'm2'],
    },
    {
      name: 'the session’s first exercise is never dropped, upper body or not',
      slots: [upper('u0'), knee('k1'), upper('u1')],
      order: ['u1', 'k1'],
    },
    {
      name: 'an upper-body exercise already logged is never dropped, and a superset holding one stays whole',
      slots: [knee('k1'), upper('u1', { logged: true }), upper('u2', { groupId: 'g' }), upper('u3', { groupId: 'g', logged: true }), upper('u4'), knee('k2')],
      order: ['u4', 'k2'],
    },
    {
      name: 'with no upper-body work, the order is the old one: from the end backwards',
      slots: [knee('a'), knee('b'), knee('c'), knee('d')],
      order: ['d', 'c', 'b'],
    },
    {
      name: 'with nothing but upper-body work, the order is the old one too',
      slots: [upper('a'), upper('b'), upper('c'), upper('d')],
      order: ['d', 'c', 'b'],
    },
  ]

  it.each(cases)('$name', ({ slots, order }) => {
    expect(orderOf(slots)).toEqual(order)
    // One exercise at a time: each 6 minutes less takes the next one in that order, and nothing else.
    const ungrouped = slots.every((s) => !s.groupId)
    if (!ungrouped) return
    const never = slots.length - order.length
    for (let n = 0; n <= order.length; n++) {
      const fit = fitToWindow(slots, (slots.length - n) * 6, REST, 0)
      expect(fit.dropped, `${n} dropped`).toEqual(order.slice(0, n))
      expect(fit.keep, `${n} dropped`).toEqual(slots.map((s) => s.slotId).filter((id) => !order.slice(0, n).includes(id)))
      expect(fit.keptMinutes).toBe((slots.length - n) * 6)
      expect(fit.fits).toBe(true)
    }
    expect(never).toBeGreaterThanOrEqual(1)
  })

  it('stops as soon as the rest fits: with room for all but one, only the last upper-body exercise goes and the knee work is whole', () => {
    const slots = [knee('k1'), upper('u1'), upper('u2'), knee('k2'), knee('k3')]
    const fit = fitToWindow(slots, 24, REST, 0)
    expect(fit.dropped).toEqual(['u2'])
    expect(fit.keep).toEqual(['k1', 'u1', 'k2', 'k3'])
  })

  it('whole exercises only: an upper-body exercise is dropped, never trimmed, even when a set less would fit', () => {
    const slots = [knee('k1'), upper('u1'), knee('k2')]
    const fit = fitToWindow(slots, 17, REST, 0)
    expect(fit.dropped).toEqual(['u1'])
    expect(fit.keptMinutes).toBe(12)
  })

  it('a session with no upper-body work fits exactly as it did before: same kept, same dropped, same minutes, whatever the flag would have been', () => {
    const slots = [knee('a'), knee('b', { optional: true }), knee('c', { groupId: 'g' }), knee('d', { groupId: 'g' }), knee('e', { rampReps: [8, 5] }), knee('x', { added: true })]
    for (const minutes of [null, 10, 15, 20, 25, 30, 40, 60]) {
      for (const warm of [0, 5]) {
        const flagged = fitToWindow(slots.map((s) => ({ ...s, upper: true })), minutes, REST, warm)
        expect(fitToWindow(slots, minutes, REST, warm), `${minutes} min, warm-up ${warm}`).toEqual(flagged)
      }
    }
  })

  it('the pool for spare time is untouched: extras are still taken from the front, upper body or not', () => {
    const own = [knee('a'), knee('b')]
    const pool = [knee('x', { extra: true }), upper('y', { extra: true }), knee('z', { extra: true })]
    expect(fitToWindow([...own, ...pool], 26, REST, 0).added).toEqual(['x', 'y'])
    const upperFirst = [upper('y', { extra: true }), knee('x', { extra: true }), knee('z', { extra: true })]
    expect(fitToWindow([...own, ...upperFirst], 26, REST, 0).added).toEqual(['y', 'x'])
  })

  it('a logged upper-body extra stays, and the cut it forces still takes the session’s upper-body work first', () => {
    const slots = [knee('k1'), upper('u1'), knee('k2'), upper('y', { extra: true, logged: true })]
    const fit = fitToWindow(slots, 18, REST, 0)
    expect(fit.dropped).toEqual(['u1'])
    expect(fit.keep).toEqual(['k1', 'k2', 'y'])
  })
})

describe('the put-back: spare minutes go to what was cut, the last cut first (PROGRAM-QUESTIONS 276)', () => {
  const knee = (id: string, over: Partial<WindowSlot> = {}) => lift(id, over)
  const upper = (id: string, over: Partial<WindowSlot> = {}) => lift(id, { upper: true, ...over })
  // 6 sets of 10: 6 × 60 s of work + 6 × 60 s of rest = 12 min, twice the others.
  const big = (id: string, over: Partial<WindowSlot> = {}) => lift(id, { sides: [{ sets: 6, repsTarget: 10, repUnit: 'reps' }], ...over })

  it('a long exercise cut last leaves minutes spare, and an upper-body exercise cut before it goes back into them', () => {
    // 30 min in all. The order is u1, then k3, then k2. At 23 min u1 goes (24 left), then k3 (12 left): 11 min spare, k3 itself is 12, u1 is 6.
    const slots = [knee('k1'), upper('u1'), knee('k2'), big('k3')]
    const fit = fitToWindow(slots, 23, REST, 0)
    expect(fit.dropped).toEqual(['k3'])
    expect(fit.keep).toEqual(['k1', 'u1', 'k2'])
    expect(fit.keptMinutes).toBe(18)
    expect(fit.fits).toBe(true)
  })

  it('knee work is offered the spare minutes before upper body', () => {
    // The order is u1, k4, k3, k2. At 22 min all of u1, k4 and k3 go (12 left). k3 can't go back (24), k4 can (18), and then u1 can't (24).
    const slots = [knee('k1'), upper('u1'), knee('k2'), big('k3'), knee('k4')]
    const fit = fitToWindow(slots, 22, REST, 0)
    expect(fit.dropped).toEqual(['u1', 'k3'])
    expect(fit.keep).toEqual(['k1', 'k2', 'k4'])
    expect(fit.keptMinutes).toBe(18)
  })

  it('among the upper-body exercises, the one cut later goes back first', () => {
    // The order is u2, u1, k3, k2. At 20 min u2, u1 and k3 go (12 left); k3 can't go back, u1 can (18), u2 then can't.
    const slots = [knee('k1'), upper('u1'), upper('u2'), knee('k2'), big('k3')]
    const fit = fitToWindow(slots, 20, REST, 0)
    expect(fit.dropped).toEqual(['u2', 'k3'])
    expect(fit.keep).toEqual(['k1', 'u1', 'k2'])
  })

  it('the optional ones and his own adds are offered the minutes last, the optional one first', () => {
    // The order is xa, ko, k3, k2. At 23 min xa, ko and k3 go (12 left); k3 can't go back, ko can (18), xa then can't.
    const slots = [knee('k1'), knee('xa', { added: true }), knee('ko', { optional: true }), knee('k2'), big('k3')]
    const fit = fitToWindow(slots, 23, REST, 0)
    expect(fit.dropped).toEqual(['xa', 'k3'])
    expect(fit.keep).toEqual(['k1', 'ko', 'k2'])
  })

  it('a superset goes back whole or not at all', () => {
    // The pair is 9 min, the order is the pair, then k3, then k2. At 21 min the pair goes (18 left) and nothing more: 3 min spare is not the pair's 9.
    const pair = [upper('p1', { groupId: 'g' }), upper('p2', { groupId: 'g' })]
    const slots = [knee('k1'), ...pair, knee('k2'), knee('k3')]
    expect(fitToWindow(slots, 21, REST, 0).dropped).toEqual(['p1', 'p2'])
    // With a long exercise last: at 20 min the pair goes (24 left), then k3 (12 left), and the pair's 9 min fit the 8 spare? No: 21 is past 20.
    const long = [knee('k1'), ...pair, knee('k2'), big('k3')]
    expect(fitToWindow(long, 20, REST, 0).dropped).toEqual(['p1', 'p2', 'k3'])
    // At 21 min they do, and the pair goes back as one.
    const back = fitToWindow(long, 21, REST, 0)
    expect(back.dropped).toEqual(['k3'])
    expect(back.keep).toEqual(['k1', 'p1', 'p2', 'k2'])
    expect(back.keptMinutes).toBe(21)
  })

  it('nothing goes back when what is kept is already past the minutes: the first exercise alone runs long', () => {
    const slots = [big('k1'), upper('u1'), knee('k2')]
    const fit = fitToWindow(slots, 10, REST, 0)
    expect(fit.dropped).toEqual(['u1', 'k2'])
    expect(fit.fits).toBe(false)
  })

  it('the warm-up’s minutes are off the top for the put-back too', () => {
    const slots = [knee('k1'), upper('u1'), knee('k2'), big('k3')]
    // 23 min with a 5 min warm-up is 18 for the exercises: u1 and k3 go (12 left), and u1's 6 go back into the 6 spare.
    const fit = fitToWindow(slots, 23, REST, 5)
    expect(fit.dropped).toEqual(['k3'])
    expect(fit.keptMinutes).toBe(23)
    // One minute less and it doesn't.
    expect(fitToWindow(slots, 22, REST, 5).dropped).toEqual(['u1', 'k3'])
  })

  it('an extra is still never added to a session with something left out, put-back or not', () => {
    const slots = [knee('k1'), upper('u1'), knee('k2'), big('k3'), knee('x', { extra: true })]
    const fit = fitToWindow(slots, 23, REST, 0)
    expect(fit.dropped).toEqual(['k3'])
    expect(fit.added).toEqual([])
  })

  // The three promises, over mixed sessions at every whole minute.
  const sessions: Record<string, WindowSlot[]> = {
    'a long knee exercise last': [knee('k1'), upper('u1'), upper('u2'), knee('k2'), big('k3')],
    'a long upper-body exercise': [knee('k1'), big('u1', { upper: true }), knee('k2'), upper('u2'), knee('k3'), knee('k4')],
    'a knee superset, an optional finisher and an add': [knee('k1'), knee('k2'), upper('u1'), upper('u2'), knee('c1', { groupId: 'c' }), knee('c2', { groupId: 'c' }), knee('c3', { groupId: 'c' }), knee('k3'), big('o1', { optional: true }), upper('a1', { added: true })],
    'a mixed superset and a logged exercise': [knee('k1'), upper('m1', { groupId: 'm' }), knee('m2', { groupId: 'm' }), upper('u1', { logged: true }), big('k2'), upper('u2'), knee('k3')],
  }

  it.each(Object.entries(sessions))('%s: what is kept fits, nothing left out would fit the spare minutes, and nothing is left out for the sake of something cut before it', (_name, slots) => {
    // The whole order, from a window nothing fits: no minutes are spare there, so nothing is put back.
    const order = fitToWindow(slots, 1, REST, 0).dropped
    const unitOf = (id: string): string[] => {
      const group = slots.find((s) => s.slotId === id)?.groupId
      return group ? slots.filter((s) => s.groupId === group).map((s) => s.slotId) : [id]
    }
    const minutesFor = (ids: readonly string[]): number => fitToWindow(slots.filter((s) => ids.includes(s.slotId)), null, REST, 0).fullMinutes
    const full = fitToWindow(slots, null, REST, 0).fullMinutes
    const floor = fitToWindow(slots, 1, REST, 0).keptMinutes
    let putBacks = 0
    for (let minutes = 1; minutes <= full + 1; minutes++) {
      const fit = fitToWindow(slots, minutes, REST, 0)
      const label = `${minutes} min`
      // Whatever can never go (the first exercise, anything logged) decides whether a fit is possible at all.
      expect(fit.fits, label).toBe(minutes >= floor)
      // Left out in the one order, never rearranged.
      expect(fit.dropped, label).toEqual(order.filter((id) => fit.dropped.includes(id)))
      if (fit.dropped.join() !== order.slice(0, fit.dropped.length).join()) putBacks++
      if (!fit.fits) continue
      const droppedUnits = [...new Set(fit.dropped.map((id) => unitOf(id).join()))].map((key) => key.split(','))
      for (const unit of droppedUnits) {
        // Nothing left out would fit the minutes that are spare.
        expect(fit.keptMinutes + minutesFor(unit), `${label}, ${unit.join('+')} in the spare minutes`).toBeGreaterThan(minutes)
        // And it was not left out for the sake of anything cut before it: even with all of those gone too, it would not fit.
        const first = unit[0] ?? ''
        const cutBefore = new Set(order.slice(0, order.indexOf(first)))
        const without = fit.keep.filter((id) => !cutBefore.has(id))
        expect(minutesFor(without) + minutesFor(unit), `${label}, ${unit.join('+')} ahead of what was cut before it`).toBeGreaterThan(minutes)
      }
    }
    // Each of these sessions does put something back at some window: the cases are not vacuous.
    expect(putBacks).toBeGreaterThan(0)
  })
})
