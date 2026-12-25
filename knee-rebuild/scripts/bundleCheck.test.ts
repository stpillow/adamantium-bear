import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { scan, SECRET_VALUES } from './bundleCheck.lib.ts'

describe('the bundle check', () => {
  it('passes the PWA as it should be', () => {
    expect(scan([
      { path: 'assets/index-abc.js', text: 'fetch("/api/auth?action=me",{credentials:"same-origin"})' },
      { path: 'index.html', text: '<html><script src="/assets/index-abc.js"></script></html>' },
      { path: 'manifest.webmanifest', text: '{"name":"Knee Rebuild"}' },
    ])).toEqual([])
  })
  it('fails on the Neon driver, PGlite, a secret’s name, the code tag or Neon’s host', () => {
    for (const text of ['import("@neondatabase/serverless")', 'new PGlite()', 'process.env.DATABASE_URL', 'AUTH_COOKIE_KEY', 'AUTH_CODE_PEPPER', 'AUTH_BOOTSTRAP_CODE', '"kr-code-v1:"', 'ep-x.us-east-2.aws.neon.tech']) {
      expect(scan([{ path: 'assets/App-1.js', text }]), text).toHaveLength(1)
    }
    expect(scan([{ path: 'sw.js', text: 'pglite' }])).toEqual(['sw.js: pglite'])
    expect(scan([{ path: 'index.html', text: 'neondatabase' }])).toEqual(['index.html: neondatabase'])
  })
  it('fails on the Strava secrets’ names and the key generation’s too', () => {
    for (const text of ['env.STRAVA_CLIENT_SECRET', 'env.STRAVA_COOKIE_KEY', 'env.AUTH_KEY_GENERATION']) expect(scan([{ path: 'assets/App-1.js', text }]), text).toHaveLength(1)
  })
  it('reads only the files the PWA ships as text', () => {
    expect(scan([{ path: 'icon-192.png', text: 'pglite' }])).toEqual([])
  })
  it('reads a source map too: its sourcesContent is the source', () => {
    expect(scan([{ path: 'assets/App-1.js.map', text: '{"sourcesContent":["process.env.DATABASE_URL"]}' }])).toEqual(['assets/App-1.js.map: DATABASE_URL'])
  })

  describe('a secret’s value, when the build has it in its environment (Vercel’s does)', () => {
    const value = 'q7Lk2-not-a-real-key-9fXw'
    it('fails on each secret’s value, naming the variable and never the value', () => {
      for (const name of SECRET_VALUES) {
        const found = scan([{ path: 'assets/App-1.js', text: `const k="${value}"` }], { [name]: value })
        expect(found, name).toEqual([`assets/App-1.js: the value of ${name}`])
        expect(found.join(' ')).not.toContain(value)
      }
      expect([...SECRET_VALUES].sort()).toEqual(['AUTH_BOOTSTRAP_CODE', 'AUTH_CODE_PEPPER', 'AUTH_COOKIE_KEY', 'DATABASE_URL', 'STRAVA_CLIENT_SECRET', 'STRAVA_COOKIE_KEY'])
    })
    it('passes when the value is nowhere in the bundle, or the variable is not set', () => {
      expect(scan([{ path: 'assets/App-1.js', text: 'const k="something else"' }], { AUTH_COOKIE_KEY: value })).toEqual([])
      expect(scan([{ path: 'assets/App-1.js', text: `const k="${value}"` }], {})).toEqual([])
    })
    it('ignores a value too short to mean anything: "1" is in every bundle', () => {
      expect(scan([{ path: 'assets/App-1.js', text: 'const n=1234567' }], { AUTH_COOKIE_KEY: '1234567' })).toEqual([])
    })
    it('reads only shipped text for values too', () => {
      expect(scan([{ path: 'icon-192.png', text: value }], { AUTH_COOKIE_KEY: value })).toEqual([])
    })
  })
})

describe('the bundle check as the build runs it', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const work = mkdtempSync(join(tmpdir(), 'kr-bundle-'))
  afterAll(() => rmSync(work, { recursive: true, force: true }))
  const value = 'q7Lk2-not-a-real-key-9fXw'
  const shipped = (name: string, text: string): string => {
    const dir = join(work, name)
    mkdirSync(join(dir, 'assets'), { recursive: true })
    writeFileSync(join(dir, 'index.html'), '<html><script src="/assets/index-abc.js"></script></html>')
    writeFileSync(join(dir, 'assets', 'index-abc.js'), text)
    return dir
  }
  const run = (script: string, dir: string, env: Record<string, string> = {}) =>
    spawnSync(join(root, 'node_modules', '.bin', 'tsx'), [script, dir], { encoding: 'utf8', env: { ...process.env, ...env } })

  it('never decides whether to run by comparing its own path: started through a symlink it still scans', () => {
    expect(readFileSync(join(root, 'scripts', 'bundleCheck.ts'), 'utf8')).not.toMatch(/process\.argv\[1\]/)
    const link = join(work, 'link')
    symlinkSync(root, link, 'dir')
    const clean = run(join(link, 'scripts', 'bundleCheck.ts'), shipped('clean', 'fetch("/api/auth")'))
    expect(clean.stdout).toMatch(/^Bundle check: 2 shipped files/)
    expect(clean.status).toBe(0)
    const leaking = run(join(link, 'scripts', 'bundleCheck.ts'), shipped('named', 'process.env.DATABASE_URL'))
    expect(leaking.status).toBe(1)
    expect(leaking.stderr).toContain('assets/index-abc.js: DATABASE_URL')
  })
  it('fails the build on a secret’s value from the environment, without printing it', () => {
    const result = run(join(root, 'scripts', 'bundleCheck.ts'), shipped('value', `const k="${value}"`), { STRAVA_CLIENT_SECRET: value })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('assets/index-abc.js: the value of STRAVA_CLIENT_SECRET')
    expect(`${result.stdout}${result.stderr}`).not.toContain(value)
  })
  it('fails, out loud, when there is no build to read', () => {
    const result = run(join(root, 'scripts', 'bundleCheck.ts'), join(work, 'absent'))
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/index\.html is missing; build first/)
  })
})
