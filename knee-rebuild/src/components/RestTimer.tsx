import { useEffect, useState } from 'react'
import { Button } from './Button.tsx'
import { restWords } from './RestTimer.helpers.ts'
import { browserWakeLock, keepAwake } from './wakeLock.ts'

/**
 * Counts down from a stored start instant, so a locked screen that freezes JavaScript timers
 * can't stretch the rest: on every tick it recomputes from the clock. While it shows, the screen
 * stays on where the browser allows it; past zero it counts up.
 */
export function RestTimer({ startedAt, seconds, onDone, onSkip, hideAfterSeconds }: { startedAt: number | null; seconds: number; onDone?: () => void; onSkip: () => void; hideAfterSeconds?: number }) {
  const [now, setNow] = useState(() => Date.now())
  const words = startedAt === null ? null : restWords(startedAt, seconds, now)
  const over = words?.over ?? false
  const showing = startedAt !== null && !(hideAfterSeconds !== undefined && now - startedAt > (seconds + hideAfterSeconds) * 1000)
  useEffect(() => {
    if (startedAt === null) return
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(t)
  }, [startedAt])
  useEffect(() => {
    if (over) onDone?.()
  }, [over, onDone])
  // On `showing` only: the tick must not ask for the lock again.
  useEffect(() => (showing ? keepAwake(browserWakeLock()) : undefined), [showing])
  if (words === null || !showing) return null
  return (
    <div role="timer" className="flex items-center justify-between gap-4 border-t border-on-dark-faint pt-4">
      <span className="font-mono text-h2 text-on-dark">{words.clock}</span>
      <span className="text-small text-on-dark-muted">{words.word}</span>
      {/* Said once when the rest ends, not on every tick. */}
      <span role="status" className="sr-only">
        {words.over ? 'Rest is up' : ''}
      </span>
      <Button variant="quiet" onClick={onSkip}>
        {words.button}
      </Button>
    </div>
  )
}
