import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * vercel.json, the deployment's own configuration (docs/ci.md). What it sends with every response
 * is asserted against a served build in e2e/pwa.spec.ts; what it tells Vercel to run is held here.
 */
interface VercelConfig {
  framework?: string
  installCommand?: string
  buildCommand?: string
  rewrites?: { source: string; destination: string }[]
  headers?: { source: string; headers: { key: string; value: string }[] }[]
  functions?: Record<string, { maxDuration?: number }>
}
const read = (file: string): string => readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8')
const config = JSON.parse(read('vercel.json')) as VercelConfig
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string>; engines?: { node?: string } }

describe('what Vercel runs', () => {
  it('installs exactly the lockfile: npm ci fails where npm install would quietly repair it', () => {
    expect(config.installCommand).toBe('npm ci')
  })
  it('builds with the package’s own build script, which ends in the bundle check, whatever the dashboard says', () => {
    expect(config.buildCommand).toBe('npm run build')
    expect(pkg.scripts['build']).toMatch(/&& tsx scripts\/bundleCheck\.ts$/)
  })
  it('on one Node major, not whichever is newest', () => {
    expect(pkg.engines?.node).toMatch(/^\d+\.x$/)
  })
})

describe('what Vercel sends', () => {
  const rules = config.headers ?? []
  const everywhere = Object.fromEntries((rules.find((r) => r.source === '/(.*)')?.headers ?? []).map((h) => [h.key, h.value]))
  const csp = Object.fromEntries(
    (everywhere['Content-Security-Policy'] ?? '')
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .map(([name, ...sources]) => [name ?? '', sources]),
  )

  it('the security headers on every path, the functions’ answers included', () => {
    expect(Object.keys(everywhere).sort()).toEqual([
      'Content-Security-Policy',
      'Cross-Origin-Opener-Policy',
      'Cross-Origin-Resource-Policy',
      'Permissions-Policy',
      'Referrer-Policy',
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'X-Frame-Options',
      'X-Robots-Tag',
    ])
    // Two years, subdomains too; no `preload`, which is a one-way door the owner has not asked for.
    expect(everywhere['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains')
  })
  it('a content security policy with nothing inline and nothing evaluated: scripts and styles from this origin only', () => {
    expect(everywhere['Content-Security-Policy']).not.toMatch(/unsafe-inline|unsafe-eval|\*|https?:/)
    expect(csp['default-src']).toEqual(["'self'"])
    expect(csp['script-src']).toEqual(["'self'"])
    expect(csp['style-src']).toEqual(["'self'"])
    expect(csp['object-src']).toEqual(["'none'"])
    expect(csp['frame-ancestors']).toEqual(["'none'"])
    expect(csp['base-uri']).toEqual(["'self'"])
    expect(csp['form-action']).toEqual(["'self'"])
    expect(csp['upgrade-insecure-requests']).toEqual([])
  })
  it('denies the sensors and devices the app never asks for, and leaves the wake lock and fullscreen alone', () => {
    const denied = (everywhere['Permissions-Policy'] ?? '').split(',').map((f) => f.trim())
    for (const feature of ['camera', 'microphone', 'geolocation', 'accelerometer', 'gyroscope', 'magnetometer', 'payment', 'usb', 'midi', 'browsing-topics']) expect(denied, feature).toContain(`${feature}=()`)
    expect(everywhere['Permissions-Policy']).not.toMatch(/screen-wake-lock|fullscreen|interest-cohort/)
  })
  it('cache lifetimes only where a file’s name says what is in it or must never be stale; never on /api, which sends its own no-store', () => {
    const cached = Object.fromEntries(rules.flatMap((r) => r.headers.filter((h) => h.key === 'Cache-Control').map((h) => [r.source, h.value])))
    expect(cached).toEqual({
      '/assets/(.*)': 'public, max-age=31536000, immutable',
      '/(workbox-[0-9a-f]{8}\\.js)': 'public, max-age=31536000, immutable',
      '/': 'no-cache',
      '/index.html': 'no-cache',
      '/sw.js': 'no-cache',
      '/manifest.webmanifest': 'no-cache',
    })
  })
  it('the SPA fallback answers neither a missing /assets/ file nor /api/ with the page', () => {
    expect(config.rewrites).toEqual([{ source: '/((?!api/|assets/).*)', destination: '/index.html' }])
  })
})

describe('the two functions', () => {
  it('each named, each given 30 seconds: a hung upstream ends there, not at the platform’s default, and the code’s own limits (8 s a database statement, 16 s of Strava calls) answer first', () => {
    const deployed = readdirSync(fileURLToPath(new URL('../api', import.meta.url))).filter((f) => f.endsWith('.ts') && !f.startsWith('_') && !f.endsWith('.test.ts'))
    expect(deployed.sort()).toEqual(['auth.ts', 'strava.ts'])
    expect(config.functions).toEqual(Object.fromEntries(deployed.map((f) => [`api/${f}`, { maxDuration: 30 }])))
  })
})
