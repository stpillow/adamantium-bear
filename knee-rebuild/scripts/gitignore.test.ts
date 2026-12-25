import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * The repository is public, and the root env.example tells the reader to copy it to `.env`. A
 * `vercel link` or `vercel env pull` run one folder too high writes .vercel/ and .env.local at the
 * root, with DATABASE_URL and the AUTH_ and STRAVA_ secrets in it. Git itself is asked what it ignores,
 * with the machine's own excludes file switched off: a developer whose global gitignore already lists
 * `.env` would otherwise see these pass whatever the repository's .gitignore says.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const ignored = (path: string, env: NodeJS.ProcessEnv = process.env): boolean =>
  spawnSync('git', ['-c', 'core.excludesFile=/dev/null', 'check-ignore', '-q', '--no-index', path], { cwd: ROOT, env }).status === 0

describe('what git ignores', () => {
  it.each(['.env', '.env.local', '.env.production.local', '.vercel/project.json', 'knee-rebuild/.env', 'knee-rebuild/.env.accounts', 'knee-rebuild/.vercel/project.json'])('%s never reaches a commit', (path) => {
    expect(ignored(path)).toBe(true)
  })
  it.each(['env.example', '.env.example', 'knee-rebuild/package-lock.json', 'knee-rebuild/.nvmrc'])('%s is still tracked', (path) => {
    expect(ignored(path)).toBe(false)
  })
  it('the answer is the repository’s own: a name only this machine’s global excludes list is not ignored', () => {
    const home = mkdtempSync(join(tmpdir(), 'kr-gitignore-'))
    try {
      mkdirSync(join(home, 'git'))
      writeFileSync(join(home, 'git', 'ignore'), 'only-this-machine-ignores-it.tmp\n')
      expect(ignored('only-this-machine-ignores-it.tmp', { ...process.env, XDG_CONFIG_HOME: home })).toBe(false)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})
