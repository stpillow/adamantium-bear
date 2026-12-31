/** What the rest timer says at `now`: the countdown, then how far past the rest it is. */
export function restWords(startedAt: number, seconds: number, now: number): { clock: string; word: string; button: string; over: boolean } {
  // A phone clock that moved back reads as just started.
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000))
  const remaining = seconds - elapsed
  if (remaining > 0) return { clock: minutes(remaining), word: 'rest', button: 'Skip rest', over: false }
  return { clock: 'Go', word: remaining === 0 ? 'rest is up' : `rest is up · ${minutes(-remaining)} over`, button: 'Hide', over: true }
}

function minutes(total: number): string {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
