import { useRoute } from '../app/router.ts'
import { Button } from '../components/Button.tsx'
import { useOnboardingStateQuietly } from '../db/hooks.ts'
import { MOVE_LIVE, movedTo } from '../rules/host.ts'
import { HIDDEN_ON, movedView } from './MovedNotice.helpers.ts'
import { openSettingsAtExport } from './Settings.tsx'

/** The page's own host, read once: it doesn't change while the page runs. Nothing while the move is off. */
const target = typeof window === 'undefined' ? null : movedTo(window.location.hostname, MOVE_LIVE)

/**
 * On the old address only, once the move is live (M-D1; PROGRAM-QUESTIONS 238 to 240): the app has
 * moved, and how to carry the log across. Everywhere else it renders nothing and reads nothing.
 */
export function MovedNotice() {
  return target === null ? null : <OldAddressNotice host={target} />
}

/**
 * Not a modal and not dismissible: it stays until the old icon is deleted. Words carry it, not color.
 * Never above logging. Nothing until storage says what this phone holds, so no frame shows the wrong
 * steps, and nothing at all when storage can't be read (the shell says why).
 */
function OldAddressNotice({ host }: { host: string }) {
  const route = useRoute()
  const state = useOnboardingStateQuietly()
  if (state === undefined || state === null || HIDDEN_ON.has(route.name)) return null
  const view = movedView(host, state)
  return (
    <aside aria-label="New address" className="mx-auto flex max-w-[36rem] flex-col gap-2 px-4 pt-4 text-small text-on-dark">
      <p>{view.lead}</p>
      {view.steps.length > 0 ? (
        <details className="text-on-dark-dim">
          <summary className="tap flex cursor-pointer items-center text-on-dark-muted">How to move</summary>
          <ol className="flex list-decimal flex-col gap-1 pl-6">
            {view.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </details>
      ) : null}
      <div className="flex flex-wrap items-center gap-4">
        {view.showExport ? (
          <Button variant="primary" onClick={openSettingsAtExport}>
            Export JSON
          </Button>
        ) : null}
        <a href={view.link.href} target="_blank" rel="noreferrer" className="tap inline-flex items-center text-small text-on-dark-dim underline underline-offset-4">
          {view.link.label}
        </a>
      </div>
    </aside>
  )
}
