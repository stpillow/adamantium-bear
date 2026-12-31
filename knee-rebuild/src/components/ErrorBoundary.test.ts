import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BootFailed, CrashScreen, ErrorBoundary } from './ErrorBoundary.tsx'

/*
 * There is no DOM in the test run (Vitest runs under node), and React's server renderer doesn't run
 * error boundaries, so the boundary is driven the way React drives it: getDerivedStateFromError
 * turns a throw into state, and render() with that state is rendered to markup.
 */

const thrown = new Error('Cannot read properties of undefined (reading "slots")')
thrown.stack = 'Error: Cannot read properties of undefined\n    at SlotCard (PhaseSessions.tsx:42:17)'

/** The app hands the export in from its own chunk; here it is never run, only offered. */
const exporter = { downloads: true, prepare: () => Promise.reject(new Error('not run')), share: () => Promise.reject(new Error('not run')) }

const markup = (screen: Parameters<typeof CrashScreen>[0]['screen']) => {
  // As App.tsx mounts them: the app's own boundary is handed the export, a screen's is not.
  const boundary = new ErrorBoundary({ screen, children: createElement('p', null, 'the screen'), ...(screen === null ? { exporter } : {}) })
  boundary.state = ErrorBoundary.getDerivedStateFromError(thrown)
  return renderToStaticMarkup(boundary.render())
}

describe('ErrorBoundary', () => {
  it('turns a throw into the fallback, keeping nothing of the error', () => {
    expect(ErrorBoundary.getDerivedStateFromError(thrown)).toEqual({ failed: true })
  })

  it('renders the screen as it is until something throws', () => {
    const boundary = new ErrorBoundary({ screen: 'week', children: createElement('p', null, 'the screen') })
    expect(renderToStaticMarkup(boundary.render())).toBe('<p>the screen</p>')
  })

  it('shows a sentence in words naming the screen, with Today and Reload, and never the error or its stack', () => {
    const html = markup('program')
    expect(html).toContain('Program stopped')
    expect(html).toContain('Something on the Program screen went wrong, so it stopped rather than show you something wrong. Everything already saved stays on this phone.')
    expect(html).toContain('>Today</button>')
    expect(html).toContain('>Reload</button>')
    expect(html).not.toContain('the screen')
    for (const leak of ['Cannot read', 'slots', 'PhaseSessions', 'at SlotCard', 'Error:']) expect(html).not.toContain(leak)
  })

  it('says the same of the whole app when no screen is named', () => {
    expect(markup(null)).toContain('The app stopped')
  })

  it('offers Export JSON when the whole app stopped: Settings, the one door to the export, is behind the same failure (hardening rob-2)', () => {
    const html = markup(null)
    expect(html).toContain('>Export JSON</button>')
    expect(html).toContain('Export JSON saves everything on this phone to one file, to keep a copy somewhere else before anything else is tried.')
    // The two ways on stay first.
    expect(html.indexOf('>Reload</button>')).toBeLessThan(html.indexOf('>Export JSON</button>'))
  })

  it('a single screen that stopped does not, even handed the export: Settings still opens from the tab bar, and Export lives there', () => {
    expect(markup('program')).not.toContain('Export JSON')
    const boundary = new ErrorBoundary({ screen: 'program', exporter, children: createElement('p', null, 'the screen') })
    boundary.state = ErrorBoundary.getDerivedStateFromError(thrown)
    expect(renderToStaticMarkup(boundary.render())).not.toContain('Export JSON')
  })
})

describe('BootFailed: the screen when the app’s code did not load', () => {
  it('says so in words with Reload alone: no Today, since no screen has loaded to go to', () => {
    const html = renderToStaticMarkup(createElement(BootFailed, { onReload: () => undefined }))
    expect(html).toContain('The app did not load')
    expect(html).toContain('Everything already saved stays on this phone.')
    expect(html).toContain('>Reload</button>')
    expect(html).not.toContain('>Today</button>')
  })
})
