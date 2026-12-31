import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * The GitHub Actions workflows (docs/ci.md), read as text: no YAML parser is a dependency here.
 * What these hold is what GitHub's "Security hardening for GitHub Actions" asks of a public
 * repository: a read-only token, every action pinned to a commit, no checkout leaving the token on
 * disk, a time limit on every job, and never pull_request_target.
 */
const WORKFLOWS = fileURLToPath(new URL('../../.github/workflows/', import.meta.url))
const read = (name: string): string => (existsSync(WORKFLOWS + name) ? readFileSync(WORKFLOWS + name, 'utf8') : '')

/** The lines of a workflow that are not comments. */
const code = (text: string): string[] => text.split('\n').filter((l) => !/^\s*#/.test(l))
/** Each top-level block (`on:`, `jobs:`, ...), by its key. */
const topLevel = (text: string, key: string): string => new RegExp(`^${key}:[^\\n]*\\n(?:(?:[ \\t]+[^\\n]*|[ \\t]*)\\n)*`, 'm').exec(text)?.[0] ?? ''
/** Each job's own block: two spaces in, under `jobs:`. */
function jobs(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  let name = ''
  for (const line of topLevel(text, 'jobs').split('\n').slice(1)) {
    const m = /^ {2}([\w-]+):\s*$/.exec(line)
    if (m) name = m[1] ?? ''
    else if (name) out[name] = `${out[name] ?? ''}${line}\n`
  }
  return out
}

function hardened(name: string): void {
  const text = read(name)
  it('exists', () => {
    expect(text).not.toBe('')
  })
  it('gives the token read access to contents and nothing else', () => {
    expect(topLevel(text, 'permissions').replace(/\s+/g, ' ').trim()).toBe('permissions: contents: read')
    // No job widens it.
    for (const [job, body] of Object.entries(jobs(text))) expect(body, job).not.toMatch(/^\s+permissions:/m)
  })
  it('pins every action to a full commit SHA, with the version beside it', () => {
    const uses = code(text).filter((l) => /^\s*(?:-\s+)?uses:/.test(l))
    expect(uses.length).toBeGreaterThan(0)
    for (const line of uses) expect(line.trim()).toMatch(/uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/)
  })
  it('leaves no token behind in a checkout', () => {
    const lines = code(text)
    lines.forEach((line, i) => {
      if (!/uses: actions\/checkout@/.test(line)) return
      // The step's own `with:` block: the lines up to the next step.
      const next = lines.findIndex((l, j) => j > i && /^\s*- /.test(l))
      const step = lines.slice(i, next === -1 ? undefined : next).join('\n')
      expect(step).toMatch(/persist-credentials: false/)
    })
  })
  it('never runs on pull_request_target, and cancels a superseded run', () => {
    expect(code(text).join('\n')).not.toMatch(/pull_request_target/)
    expect(topLevel(text, 'concurrency')).toMatch(/group: \S+/)
    expect(topLevel(text, 'concurrency')).toMatch(/cancel-in-progress: \S+/)
  })
  it('gives every job a time limit', () => {
    const all = jobs(text)
    expect(Object.keys(all).length).toBeGreaterThan(0)
    for (const [job, body] of Object.entries(all)) expect(body, job).toMatch(/^ {4}timeout-minutes: \d+$/m)
  })
}

describe('knee-rebuild-ci.yml', () => {
  hardened('knee-rebuild-ci.yml')
  const text = read('knee-rebuild-ci.yml')
  const all = jobs(text)

  it('runs on pull requests and pushes to dev and main', () => {
    const on = topLevel(text, 'on')
    expect(on).toMatch(/pull_request:\n\s+branches: \[dev, main\]/)
    expect(on).toMatch(/push:\n\s+branches: \[dev, main\]/)
  })
  it('has no workflow-level path filter: a required check a filter skips stays pending for ever', () => {
    expect(topLevel(text, 'on')).not.toMatch(/paths(?:-ignore)?:/)
    // The filter is the `changes` job instead, and the base commit reaches its script through env only.
    const compared = /git diff --quiet "\$BASE" HEAD -- (.+?);/.exec(all['changes'] ?? '')?.[1]?.split(' ') ?? []
    expect(compared).toContain('knee-rebuild')
    // Everything outside knee-rebuild/ that this suite reads is in the comparison too, or a pull request could weaken one of
    // those files with the tests that guard it skipped and the gate green (scripts/gitignore.test.ts, and the two describes below).
    for (const read of ['.gitignore', '.github/dependabot.yml', '.github/workflows/bootstrap-smoke-test.yml', '.github/workflows/knee-rebuild-ci.yml']) {
      expect(compared.some((entry) => read === entry || read.startsWith(`${entry}/`)), read).toBe(true)
    }
    for (const line of code(text)) if (/^\s+(?:run: |git |echo |if |npm |npx )/.test(line)) expect(line).not.toMatch(/\$\{\{\s*github\.(?:event|head_ref)/)
  })
  it('check runs the same check and build a milestone exits on, from a clean install without install scripts', () => {
    const check = all['check'] ?? ''
    expect(check).toMatch(/run: npm ci --ignore-scripts/)
    expect(check).toMatch(/run: npm run check/)
    expect(check).toMatch(/run: npm run build/)
    expect(check).toMatch(/node-version-file: knee-rebuild\/\.nvmrc/)
  })
  it('e2e installs the Chromium its pinned Playwright wants, and keeps the traces of a failure', () => {
    const e2e = all['e2e'] ?? ''
    expect(e2e).toMatch(/run: npx playwright install --with-deps chromium/)
    expect(e2e).toMatch(/run: npm run e2e/)
    expect(e2e).toMatch(/if: failure\(\)/)
    expect(e2e).toMatch(/path: knee-rebuild\/test-results\//)
  })
  it('gate is the one check to require: it runs always and fails unless the others passed or were skipped', () => {
    const gate = all['gate'] ?? ''
    expect(gate).toMatch(/if: always\(\)/)
    expect(gate).toMatch(/needs: \[changes, check, e2e\]/)
  })
  it('the Node major is one number, the same for CI (.nvmrc) and Vercel (engines)', () => {
    const nvmrc = readFileSync(fileURLToPath(new URL('../.nvmrc', import.meta.url)), 'utf8').trim()
    const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')) as { engines?: { node?: string } }
    expect(nvmrc).toMatch(/^\d+$/)
    expect(pkg.engines?.node).toBe(`${nvmrc}.x`)
  })
  it('while Capacitor’s CLI wants a newer Node than the pin, ios:sync asks it first and docs/ci.md names the exception', () => {
    const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
    const pin = Number(read('../.nvmrc').trim())
    const lock = JSON.parse(read('../package-lock.json')) as { packages: Record<string, { engines?: { node?: string } }> }
    const wants = Number(/\d+/.exec(lock.packages['node_modules/@capacitor/cli']?.engines?.node ?? '')?.[0] ?? 0)
    if (wants <= pin) return
    const pkg = JSON.parse(read('../package.json')) as { scripts: Record<string, string> }
    // The CLI's own refusal, before a whole build is spent finding it out.
    expect(pkg.scripts['ios:sync']).toMatch(/^cap --version && /)
    const node = read('../docs/ci.md').split('\n').find((line) => line.startsWith('- Node:')) ?? ''
    expect(node).toContain(`Node ${wants}`)
    expect(node).toMatch(/ios:sync/)
  })
})

// The skills repository's own workflow, hardened the same way without changing what it tests.
describe('bootstrap-smoke-test.yml', () => {
  hardened('bootstrap-smoke-test.yml')
})

describe('dependabot.yml', () => {
  const file = fileURLToPath(new URL('../../.github/dependabot.yml', import.meta.url))
  const text = existsSync(file) ? readFileSync(file, 'utf8') : ''
  /** Each `- package-ecosystem:` entry, by its ecosystem. */
  const entries = Object.fromEntries(
    text
      .split(/^ {2}- (?=package-ecosystem:)/m)
      .slice(1)
      .map((e) => [/package-ecosystem: (\S+)/.exec(e)?.[1] ?? '', e]),
  )

  it('watches the app’s lockfile weekly, into dev, minor and patch updates grouped', () => {
    const npm = entries['npm'] ?? ''
    expect(npm).toMatch(/directory: \/knee-rebuild\n/)
    expect(npm).toMatch(/target-branch: dev\n/)
    expect(npm).toMatch(/interval: weekly\n/)
    expect(npm).toMatch(/dependency-type: production\n\s+update-types: \[minor, patch\]/)
    expect(npm).toMatch(/dependency-type: development\n\s+update-types: \[minor, patch\]/)
  })
  it('keeps the workflows’ SHA pins fresh, weekly', () => {
    const actions = entries['github-actions'] ?? ''
    expect(actions).toMatch(/directory: \/\n/)
    expect(actions).toMatch(/interval: weekly\n/)
  })
  it('waits a week before taking a fresh release', () => {
    for (const [name, entry] of Object.entries(entries)) expect(entry, name).toMatch(/cooldown:\n\s+default-days: 7\n/)
    expect(Object.keys(entries).sort()).toEqual(['github-actions', 'npm'])
  })
})
