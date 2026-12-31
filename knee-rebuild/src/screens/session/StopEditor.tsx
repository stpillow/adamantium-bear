import { useState } from 'react'
import { Button } from '../../components/Button.tsx'
import type { StopReason } from '../../schema/index.ts'
import { STOP_REASONS, stopReasonLabel } from '../SessionRunner.helpers.ts'

/** A stopped set's reason: change it, or (with `liftLabel`) say it was not a stop. */
export function StopEditor({
  reason,
  liftLabel,
  busy,
  onReason,
  onLift,
}: {
  reason: StopReason | undefined
  liftLabel: string | null
  busy: boolean
  onReason: (reason: StopReason) => void
  onLift: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-body text-on-dark">Stopped: {stopReasonLabel(reason).toLowerCase()}.</p>
      {open ? (
        <>
          {STOP_REASONS.map((r) => (
            <Button
              key={r.value}
              wide
              aria-pressed={r.value === reason}
              disabled={busy}
              onClick={() => {
                setOpen(false)
                onReason(r.value)
              }}
            >
              {r.value === reason ? '✓ ' : ''}
              {r.label}
            </Button>
          ))}
          <Button variant="quiet" onClick={() => setOpen(false)}>
            Back
          </Button>
        </>
      ) : (
        <Button variant="quiet" className="self-start" onClick={() => setOpen(true)}>
          Change the reason
        </Button>
      )}
      {liftLabel !== null ? (
        <Button disabled={busy} onClick={onLift}>
          {liftLabel}
        </Button>
      ) : null}
    </div>
  )
}
