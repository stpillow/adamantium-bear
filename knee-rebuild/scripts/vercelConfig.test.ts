import { readFileSync } from 'node:fs'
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
