import { navigate, type Route } from '../app/router.ts'
import { IS_IOS_APP } from '../app/shell.ts'
import { Button } from '../components/Button.tsx'
import { Screen } from '../components/Screen.tsx'

/** More's screens in three groups, so seven doors read as three short lists: what gets logged, the program and where it runs, and this phone. */
const GROUPS: { label: string; doors: { name: string; route: Route }[] }[] = [
  {
    label: 'Log',
    doors: [
      { name: 'Morning check', route: { name: 'morning' } },
      { name: 'Log a run', route: { name: 'run' } },
      { name: 'Import from Strava', route: { name: 'strava' } },
      { name: 'Import from Apple Health', route: { name: 'health' } },
    ],
  },
  {
    label: 'Program',
    doors: [
      { name: 'Program', route: { name: 'program' } },
      { name: 'Where you train', route: { name: 'locations' } },
      { name: 'For the next program update', route: { name: 'next-update' } },
    ],
  },
  {
    label: 'This phone',
    doors: [{ name: 'Settings', route: { name: 'settings' } }],
  },
]

/** The iPhone app has no way to connect to Strava yet (M-N2); it reads Apple Health instead. Each build shows its own import door. */
const shown = (door: { route: Route }): boolean => door.route.name !== (IS_IOS_APP ? 'strava' : 'health')

export function More() {
  return (
    <Screen title="More" lead="The rest of the app.">
      {GROUPS.map((group) => (
        <section key={group.label} aria-label={group.label} className="flex flex-col gap-3">
          <h2 className="font-mono text-small font-normal uppercase tracking-[0.22em] text-on-dark-muted">{group.label}</h2>
          {group.doors.filter(shown).map((door) => (
            // The arrow is a shape for "opens a screen"; the button's name stays the screen's own.
            <Button key={door.name} wide onClick={() => navigate(door.route)} className="flex items-center justify-between gap-4 text-left">
              <span className="min-w-0">{door.name}</span>
              <span aria-hidden="true" className="shrink-0 font-mono text-on-dark-muted">
                →
              </span>
            </Button>
          ))}
        </section>
      ))}
    </Screen>
  )
}
