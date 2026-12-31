import { describe, expect, it } from 'vitest'
import { RESCUE_EXPORT_NOTE, SCREEN_NAMES, bootFailedWords, crashWords, rescueExportWords, storageFailedWords, unreadableRowsWords } from './ErrorBoundary.helpers.ts'

describe('crashWords: what a screen that threw says instead of a blank app', () => {
  it('names the screen, says in words that what was saved is kept, and points to Today or Reload', () => {
    expect(crashWords('week')).toEqual({
      title: 'Week stopped',
      sentence: 'Something on the Week screen went wrong, so it stopped rather than show you something wrong. Everything already saved stays on this phone.',
      next: 'Go to Today, or reload the app.',
    })
    expect(crashWords('session').sentence).toContain('the Session runner screen')
  })

  it('says the same of the whole app when no screen can be named', () => {
    expect(crashWords(null)).toEqual({
      title: 'The app stopped',
      sentence: 'Something in the app went wrong, so it stopped rather than show you something wrong. Everything already saved stays on this phone.',
      next: 'Go to Today, or reload the app.',
    })
  })

  it('names every route by the words its screen or button uses, each once', () => {
    expect(SCREEN_NAMES).toEqual({
      today: 'Today',
      session: 'Session runner',
      morning: 'Morning check',
      run: 'Log a run',
      week: 'Week',
      progress: 'Progress',
      gates: 'Gates',
      program: 'Program',
      settings: 'Settings',
      more: 'More',
      locations: 'Where you train',
      location: 'Location editor',
      'new-location': 'New location',
      'next-update': 'For the next program update',
      preview: 'Session preview',
      strava: 'Import from Strava',
      health: 'Import from Apple Health',
      koos: 'KOOS',
      'acl-rsi': 'ACL-RSI',
      welcome: 'Set up Knee Rebuild',
    })
    const names = Object.values(SCREEN_NAMES)
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('storageFailedWords: what the app says when storage can’t be opened at launch', () => {
  it('names the phone’s refusal, the private-browsing case, and Reload as the way on', () => {
    expect(storageFailedWords('settings row is not readable', false)).toEqual({
      title: 'Storage could not be opened',
      sentence: 'The app keeps everything on this phone, and the phone refused: settings row is not readable. Private browsing blocks it on iOS; open the app from the home screen icon instead.',
      next: 'Reload tries again. Everything already saved stays on this phone.',
    })
  })

  it('points to the new version when one is waiting: a build that can’t read storage is replaced by Reload now, without force-quitting', () => {
    expect(storageFailedWords('x', true).next).toBe('A new version is ready, and it may read storage where this one can’t. Reload now brings it in; everything already saved stays on this phone.')
  })
})

describe('bootFailedWords: what shows when the app’s own code could not be fetched or started', () => {
  it('says in words that nothing opened, that what was saved is kept, and that Reload tries again', () => {
    expect(bootFailedWords()).toEqual({
      title: 'The app did not load',
      sentence: 'Part of the app could not be fetched, so it has not opened. Everything already saved stays on this phone.',
      next: 'Reload tries again. After an update the first load needs a connection.',
    })
  })

  it('in the iPhone app, which fetches nothing, says the code did not start and what to do if Reload does not help', () => {
    const app = bootFailedWords(true)
    expect(app).toEqual({
      title: 'The app did not load',
      sentence: 'The app’s code did not start, so it has not opened. Everything already saved stays on this phone.',
      next: 'Reload tries again. If it stays like this, install the app again from Xcode: installing over it keeps the log.',
    })
    expect(`${app.sentence} ${app.next}`).not.toMatch(/fetch|connection|update/i)
  })
})

describe('index.html: the screen the page carries until the app’s first render replaces it', () => {
  const html = import.meta.glob<string>('/index.html', { query: '?raw', import: 'default', eager: true })['/index.html'] ?? ''
  const root = /<div id="root">([\s\S]*?)<\/div>\s*<script/.exec(html)?.[1] ?? ''

  it('names the app, says it is opening, and holds a late line with a plain Reload link to the start URL', () => {
    expect(root).toContain('<h1 class="font-display text-h2 text-on-dark">Knee Rebuild</h1>')
    expect(root).toContain('Opening…')
    expect(root).toMatch(/<div class="boot-late[^"]*">[\s\S]*The app has not loaded\. Everything saved stays on this phone\.[\s\S]*<a class="tap [^"]*" href="\/">Reload<\/a>/)
  })

  it('is markup only: the content security policy allows no inline script, and no inline style is leaned on', () => {
    expect(html).not.toMatch(/\sstyle=/)
    expect(html).not.toContain('<style')
    expect(html.match(/<script\b[^>]*>/g)).toEqual(['<script type="module" src="/src/main.tsx">'])
    expect(html).not.toMatch(/\son[a-z]+=/)
  })
})

describe('the export offered where the app stopped (hardening rob-2)', () => {
  it('says what the button does before it is tapped', () => {
    expect(RESCUE_EXPORT_NOTE).toBe('Export JSON saves everything on this phone to one file, to keep a copy somewhere else before anything else is tried.')
  })

  it('says what became of the file, in words, each way it can go', () => {
    const name = 'knee-rebuild-2026-11-03.json'
    expect(rescueExportWords({ kind: 'shared', name })).toBe('knee-rebuild-2026-11-03.json went to the share sheet. Keep it off this phone: in Files on iCloud Drive, or on a Mac.')
    expect(rescueExportWords({ kind: 'saving', name })).toBe('knee-rebuild-2026-11-03.json is saving to Downloads. Keep a copy off this phone: in Files on iCloud Drive, or on a Mac.')
    expect(rescueExportWords({ kind: 'closed' })).toBe('Not exported: the share sheet closed before the file went anywhere. Share the file again when ready.')
    expect(rescueExportWords({ kind: 'needs-tap' })).toBe('The phone wants a fresh tap before it shares. Tap Share the file again.')
    expect(rescueExportWords({ kind: 'share-failed', reason: new Error('no targets') })).toBe('The share sheet failed (no targets). Save the file with the link instead.')
    expect(rescueExportWords({ kind: 'share-retry', reason: new Error('no targets') })).toBe('The share sheet failed (no targets). Tap Share the file again.')
    expect(rescueExportWords({ kind: 'nothing', reason: new Error('the database is closed') })).toBe('Nothing was exported (the database is closed).')
    expect(rescueExportWords({ kind: 'nothing', reason: '' })).toBe('Nothing was exported (no reason was given).')
  })

  it('names how many stored rows no longer read, as Settings’ Export does: the file keeps them', () => {
    expect(unreadableRowsWords(1)).toBe('One row on this phone no longer read as the app stores them. The file keeps them as they are, but importing it would be refused until they are fixed:')
    expect(unreadableRowsWords(3)).toBe('3 rows on this phone no longer read as the app stores them. The file keeps them as they are, but importing it would be refused until they are fixed:')
  })
})
