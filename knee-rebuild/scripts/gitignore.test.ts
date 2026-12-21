import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * The repository is public, and the root env.example tells the reader to copy it to `.env`. A
 * `vercel link` or `vercel env pull` run one folder too high writes .vercel/ and .env.local at the
 * root, with DATABASE_URL and the AUTH_ and STRAVA_ secrets in it. Git itself is asked what it ignores.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const ignored = (path: string): boolean => spawnSync('git', ['check-ignore', '-q', '--no-index', path], { cwd: ROOT }).status === 0

describe('what git ignores', () => {
  it.each(['.env', '.env.local', '.env.production.local', '.vercel/project.json', 'knee-rebuild/.env', 'knee-rebuild/.env.accounts', 'knee-rebuild/.vercel/project.json'])('%s never reaches a commit', (path) => {
    expect(ignored(path)).toBe(true)
  })
  it.each(['env.example', '.env.example', 'knee-rebuild/package-lock.json', 'knee-rebuild/.nvmrc'])('%s is still tracked', (path) => {
    expect(ignored(path)).toBe(false)
  })
})
