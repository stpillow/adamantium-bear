import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { BootFailed, ErrorBoundary } from './components/ErrorBoundary.tsx'
import { ProgramError } from './components/ProgramError.tsx'
import { seedError } from './program/seed.ts'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('index.html has no #root element')
const root = createRoot(rootElement)

if (seedError) {
  // Nothing that reads the program has been loaded yet, so this screen can always render.
  root.render(
    <StrictMode>
      <ProgramError error={seedError} />
    </StrictMode>,
  )
} else {
  // Until the app has rendered, a failure to fetch or start its code shows a sentence and Reload in
  // place of index.html's static screen, never a blank one. Once the app is up these listeners are
  // gone: its own boundaries and each screen's words take over, and the console keeps the error.
  const bootFailed = (): void => {
    root.render(
      <StrictMode>
        <BootFailed onReload={() => window.location.reload()} />
      </StrictMode>,
    )
  }
  window.addEventListener('error', bootFailed)
  window.addEventListener('unhandledrejection', bootFailed)
  const booted = (): void => {
    window.removeEventListener('error', bootFailed)
    window.removeEventListener('unhandledrejection', bootFailed)
  }
  // App's own boundary names the screen that threw; this one catches the app shell itself (storage, the tab bar).
  import('./App.tsx')
    .then(({ App, rescueExporter }) => {
      booted()
      root.render(
        <StrictMode>
          <ErrorBoundary screen={null} exporter={rescueExporter}>
            <App />
          </ErrorBoundary>
        </StrictMode>,
      )
    })
    .catch((e: unknown) => {
      // The chunk did not arrive (offline, a deploy replaced it) or did not evaluate.
      booted()
      console.error(e)
      bootFailed()
    })
}
