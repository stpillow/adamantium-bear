/**
 * What the bundle check looks for (scripts/bundleCheck.ts is the command; the tests read this file,
 * since importing the command would run it). Pure: files in, findings out.
 */

/** Names and marks that belong to api/ and the dev scripts only: the Neon driver, PGlite, a secret's name, the code hash's tag, Neon's host. */
export const SERVER_ONLY =
  /neondatabase|pglite|DATABASE_URL|AUTH_COOKIE_KEY|AUTH_CODE_PEPPER|AUTH_BOOTSTRAP|AUTH_KEY_GENERATION|STRAVA_CLIENT_SECRET|STRAVA_COOKIE_KEY|kr-code-v1|neon\.tech/i

/** The files the PWA ships as text. A source map counts: its sourcesContent is the source. */
export const SHIPPED = /\.(?:js|mjs|html|webmanifest|json|css|map)$/

/**
 * The secrets whose VALUE is looked for as well, when the build's environment holds it (Vercel's
 * does): a `define` or a VITE_-prefixed copy would put the value in the bundle without its name.
 */
export const SECRET_VALUES = ['DATABASE_URL', 'AUTH_COOKIE_KEY', 'AUTH_CODE_PEPPER', 'AUTH_BOOTSTRAP_CODE', 'STRAVA_CLIENT_SECRET', 'STRAVA_COOKIE_KEY'] as const

/** Shorter than this a value says nothing: "1" is in every bundle. */
const MIN_VALUE_LENGTH = 8

/**
 * Each shipped file that names something server-only, with what it named; and each that holds a
 * secret's value from `env`, with the variable's name, never the value.
 */
export function scan(files: readonly { path: string; text: string }[], env: Readonly<Record<string, string | undefined>> = {}): string[] {
  const values = SECRET_VALUES.flatMap((name) => {
    const value = env[name]
    return value !== undefined && value.length >= MIN_VALUE_LENGTH ? [{ name, value }] : []
  })
  const found: string[] = []
  for (const f of files) {
    if (!SHIPPED.test(f.path)) continue
    const m = SERVER_ONLY.exec(f.text)
    if (m) found.push(`${f.path}: ${m[0]}`)
    for (const { name, value } of values) if (f.text.includes(value)) found.push(`${f.path}: the value of ${name}`)
  }
  return found
}
