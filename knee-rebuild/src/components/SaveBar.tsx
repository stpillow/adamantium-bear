import { Button } from './Button.tsx'

/**
 * A form's Save, kept above the tab bar the whole way down: a line saying what saving will do or what
 * it waits for, a failed save's sentence, and the button.
 *
 * Sticky, not fixed: as the last child of Screen it keeps its own place at the end of the page, so
 * Screen reserves no extra room. It sits 44px up, which tucks its lower edge just under the tab bar.
 * No z-index: the tab bar comes later in the page and stays on top. The session runner's DoneBar is
 * not reused: it is fixed at the very bottom, where there is no tab bar.
 */
export function SaveBar({ line, label, disabled = false, error = null, onPress }: { line: string; label: string; disabled?: boolean; error?: string | null; onPress: () => void }) {
  return (
    <div role="group" aria-label="Save" className="sticky bottom-[calc(44px+env(safe-area-inset-bottom))] -mx-4 border-t border-on-dark-faint bg-navy px-4 py-3">
      <div className="flex flex-col gap-2">
        {error ? (
          <p role="alert" className="text-body text-on-dark wrap-anywhere">
            {error}
          </p>
        ) : null}
        <p className="text-small text-on-dark-dim wrap-anywhere">{line}</p>
        <Button variant="primary" wide disabled={disabled} onClick={onPress}>
          {label}
        </Button>
      </div>
    </div>
  )
}
