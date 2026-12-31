import { useState } from 'react'
import { Button } from '../../components/Button.tsx'
import { reopenWorkout } from '../../db/repo.ts'
import type { EngineMode } from '../../rules/engineMode.ts'
import { carryOnWords } from './Summary.helpers.ts'

const LABEL = 'Carry on with this session'

/** Takes back a Finish or End tapped too early, today. The live workout query puts the runner back on this route. */
export function CarryOn({ mode, workoutId, setCount }: { mode: EngineMode; workoutId: string; setCount: number }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function reopen() {
    setBusy(true)
    setError(null)
    try {
      await reopenWorkout(workoutId)
    } catch (e) {
      setError(`Could not reopen the session: ${e instanceof Error ? e.message : String(e)}. Tap again.`)
    } finally {
      setBusy(false)
    }
  }
  if (!open) {
    return (
      <Button className="self-start" onClick={() => setOpen(true)}>
        {LABEL}
      </Button>
    )
  }
  return (
    <section aria-label={LABEL} className="flex flex-col gap-3 rounded-md bg-navy-lift p-4">
      <p className="text-body text-on-dark">{carryOnWords(mode, setCount)}</p>
      <Button variant="primary" wide disabled={busy} onClick={() => void reopen()}>
        Yes, reopen it
      </Button>
      {error ? (
        <p role="alert" className="text-body text-on-dark wrap-anywhere">
          {error}
        </p>
      ) : null}
      <Button variant="quiet" onClick={() => setOpen(false)}>
        Leave it as it is
      </Button>
    </section>
  )
}
