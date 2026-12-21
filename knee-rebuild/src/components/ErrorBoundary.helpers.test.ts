import { describe, expect, it } from 'vitest'
import { SCREEN_NAMES, bootFailedWords, crashWords, storageFailedWords } from './ErrorBoundary.helpers.ts'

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
