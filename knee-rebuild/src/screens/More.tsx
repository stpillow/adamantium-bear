import { navigate } from '../app/router.ts'
import { IS_IOS_APP } from '../app/shell.ts'
import { Button } from '../components/Button.tsx'
import { Screen } from '../components/Screen.tsx'

export function More() {
  return (
    <Screen title="More" lead="The rest of the app.">
      <div className="flex flex-col gap-3">
        <Button wide onClick={() => navigate({ name: 'morning' })}>Morning check</Button>
        <Button wide onClick={() => navigate({ name: 'run' })}>Log a run</Button>
        {/* The iPhone app has no way to connect to Strava yet (M-N2); it reads Apple Health instead. */}
        {IS_IOS_APP ? <Button wide onClick={() => navigate({ name: 'health' })}>Import from Apple Health</Button> : <Button wide onClick={() => navigate({ name: 'strava' })}>Import from Strava</Button>}
        <Button wide onClick={() => navigate({ name: 'locations' })}>Where you train</Button>
        <Button wide onClick={() => navigate({ name: 'next-update' })}>For the next program update</Button>
        <Button wide onClick={() => navigate({ name: 'program' })}>Program</Button>
        <Button wide onClick={() => navigate({ name: 'settings' })}>Settings</Button>
      </div>
    </Screen>
  )
}
