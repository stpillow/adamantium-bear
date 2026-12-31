import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/*
 * The lint gate (docs/ci.md): `npm run lint` has to fail on a violation, or `npm run check` and CI
 * pass code that oxlint only warned about. Each fixture below is linted the way the script lints
 * (package.json's own flags, .oxlintrc.json's own rules) and must be reported.
 */
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OXLINT = join(ROOT, 'node_modules', '.bin', 'oxlint')
const lintScript = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts['lint'] ?? ''

const FIXTURES: Record<string, { source: string; rule: string | null }> = {
  // The new JSX transform needs no React import, and the status and radio roles are deliberate.
  'clean.tsx': {
    source: "import { useState } from 'react'\nexport function Clean({ items }: { items: string[] }) {\n  const [n] = useState(0)\n  return <ul>{items.map((i) => <li key={i}>{i}{n}</li>)}<li role=\"status\">ok</li></ul>\n}\n",
    rule: null,
  },
  'debugger.ts': { source: 'export function stop(): void {\n  debugger\n}\n', rule: 'no-debugger' },
  'conditionalHook.tsx': {
    source: "import { useState } from 'react'\nexport function Probe({ on }: { on: boolean }) {\n  if (on) return null\n  const [n] = useState(0)\n  return <p>{n}</p>\n}\n",
    rule: 'rules-of-hooks',
  },
  'missingDependency.tsx': {
    source: "import { useEffect } from 'react'\nexport function Probe({ n, tell }: { n: number; tell: (n: number) => void }) {\n  useEffect(() => {\n    tell(n)\n  }, [tell])\n  return null\n}\n",
    rule: 'exhaustive-deps',
  },
  'missingKey.tsx': {
    source: 'export function Probe({ items }: { items: string[] }) {\n  return <ul>{items.map((i) => <li>{i}</li>)}</ul>\n}\n',
    rule: 'jsx-key',
  },
  'missingAlt.tsx': { source: 'export function Probe() {\n  return <img src="/icon-192.png" />\n}\n', rule: 'alt-text' },
  'clickOnDiv.tsx': {
    source: 'export function Probe({ go }: { go: () => void }) {\n  return <div onClick={go}>Go</div>\n}\n',
    rule: 'click-events-have-key-events',
  },
}

let dir = ''
let status: number | null = null
let reported: { file: string; rule: string }[] = []

/** One oxlint run over every fixture, with the lint script's own flags. */
function run(): void {
  const [bin, ...flags] = lintScript.split(/\s+/)
  expect(bin).toBe('oxlint')
  const result = spawnSync(OXLINT, [...flags, '-c', join(ROOT, '.oxlintrc.json'), '-f', 'unix', dir], { encoding: 'utf8' })
  status = result.status
  reported = [...`${result.stdout}`.matchAll(/([\w.-]+\.tsx?):\d+:\d+: .*\[\w+\/[\w-]+\(([\w-]+)\)\]/g)].map((m) => ({ file: m[1] ?? '', rule: m[2] ?? '' }))
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'kr-lint-'))
  for (const [name, f] of Object.entries(FIXTURES)) writeFileSync(join(dir, name), f.source)
  run()
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('the lint gate', () => {
  it('exits non-zero when a file breaks a rule', () => {
    expect(status).not.toBe(0)
  })
  it('fails on warnings too, so a rule enabled at warn later still gates', () => {
    expect(lintScript.split(/\s+/)).toContain('--deny-warnings')
  })
  it.each(Object.entries(FIXTURES).filter(([, f]) => f.rule !== null))('reports %s', (name, f) => {
    expect(reported.filter((r) => r.file === name).map((r) => r.rule)).toContain(f.rule)
  })
  it('reports nothing on a clean component', () => {
    expect(reported.filter((r) => r.file === 'clean.tsx')).toEqual([])
  })
})
