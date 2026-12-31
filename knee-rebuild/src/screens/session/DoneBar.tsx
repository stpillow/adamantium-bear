import type { ReactNode } from 'react'
import { Button } from '../../components/Button.tsx'

/**
 * The one place the thumb goes between sets, fixed at the bottom: the rest timer when one is
 * running, a line saying exactly what the button will log, and the button itself. Above the line, a
 * question about the set (`check`) and a failed save (`error`), where the thumb already is.
 */
export function DoneBar({ timer, check, error, line, label, disabled, onPress }: { timer?: ReactNode; check?: ReactNode; error?: string | null; line: string; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <div aria-label="Done bar" className="fixed inset-x-0 bottom-0 z-10 border-t border-on-dark-faint bg-navy px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-[36rem] flex-col gap-2">
        {timer}
        {check}
        {error ? (
          <p role="alert" className="text-body text-on-dark wrap-anywhere">
            {error}
          </p>
        ) : null}
        <p className="text-small text-on-dark-dim wrap-anywhere">{line}</p>
        <Button variant="primary" wide disabled={disabled} onClick={onPress} className="touch-manipulation">
          {label}
        </Button>
      </div>
    </div>
  )
}
