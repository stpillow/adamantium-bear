/**
 * The bundle check (M-U2): `npm run build` ends here, and so does Vercel's build. It reads every
 * file the PWA ships (dist/) and fails the build if the accounts' server side shows up in it: the
 * Neon driver, PGlite, a secret's name or (when the environment holds it) its value, the code hash's
 * tag or Neon's host. Those belong to api/ and the dev scripts only; the phone only ever calls its
 * own /api/auth and /api/strava.
 *
 * A command, not a module: it always runs. It used to run only when its own URL equalled the path it
 * was started by, and a symlinked path made that false: no output, exit 0, nothing scanned. What it
 * looks for is scripts/bundleCheck.lib.ts, which the tests import.
 *
 *   tsx scripts/bundleCheck.ts [dir]     dir: the build to read, dist/ by default
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scan, SHIPPED } from './bundleCheck.lib.ts'

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

function main(dir: string | undefined): number {
  const dist = dir ? resolve(dir) : fileURLToPath(new URL('../dist', import.meta.url))
  const paths = existsSync(dist) ? walk(dist).filter((p) => SHIPPED.test(p)) : []
  if (!paths.some((p) => relative(dist, p) === 'index.html')) {
    process.stderr.write(`Bundle check: ${join(dist, 'index.html')} is missing; build first.\n`)
    return 1
  }
  const found = scan(paths.map((p) => ({ path: relative(dist, p), text: readFileSync(p, 'utf8') })), process.env)
  if (found.length > 0) {
    process.stderr.write(`Bundle check failed: server-only code, names or secret values in the PWA bundle:\n${found.map((f) => `  ${f}`).join('\n')}\n`)
    return 1
  }
  process.stdout.write(`Bundle check: ${paths.length} shipped files, none names the Neon driver, PGlite or an account secret, or holds a secret's value.\n`)
  return 0
}

process.exitCode = main(process.argv[2])
