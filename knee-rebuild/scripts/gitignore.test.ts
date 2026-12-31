import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * The repository is public, and the root env.example tells the reader to copy it to `.env`. A
 * `vercel link` or `vercel env pull` run one folder too high writes .vercel/ and .env.local at the
 * root, with DATABASE_URL and the AUTH_ and STRAVA_ secrets in it. Git itself is asked what it ignores
 * and which line decides it, and only a line in a tracked .gitignore counts: a developer whose global
 * gitignore or whose clone's .git/info/exclude already lists `.env` would otherwise see these pass
 * whatever the repository's .gitignore says.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const TRACKED_RULES = ['.gitignore', 'knee-rebuild/.gitignore']
/** Whether a tracked .gitignore ignores the path. Git names the deciding line (`-v`: source, line, pattern), and only one in a file every clone has counts. */
const ignored = (path: string, env: NodeJS.ProcessEnv = process.env): boolean => {
  const asked = spawnSync('git', ['-c', 'core.excludesFile=/dev/null', 'check-ignore', '-v', '--no-index', path], { cwd: ROOT, env, encoding: 'utf8' })
  const [, source, pattern] = /^(.*):\d+:(.*)\t/.exec(asked.stdout) ?? []
  // With -v a `!` line that un-ignores the path is printed too, and the exit is still 0.
  return asked.status === 0 && source !== undefined && TRACKED_RULES.includes(source) && pattern !== undefined && !pattern.startsWith('!')
}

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
  it('nor a name only this clone’s own .git/info/exclude lists', () => {
    // A git directory of its own, so the real clone's files are left alone: the same work tree, another info/exclude.
    const gitDir = mkdtempSync(join(tmpdir(), 'kr-gitdir-'))
    try {
      expect(spawnSync('git', ['init', '--bare', '-q', gitDir]).status).toBe(0)
      mkdirSync(join(gitDir, 'info'), { recursive: true })
      writeFileSync(join(gitDir, 'info', 'exclude'), 'only-this-clone-ignores-it.tmp\n.env\n')
      const env = { ...process.env, GIT_DIR: gitDir, GIT_WORK_TREE: ROOT }
      expect(ignored('only-this-clone-ignores-it.tmp', env)).toBe(false)
      // And a name both list is still ignored: the repository's own line is the one that counts.
      expect(ignored('.env', env)).toBe(true)
    } finally {
      rmSync(gitDir, { recursive: true, force: true })
    }
  })
})
