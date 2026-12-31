import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * The app's code is one chunk, and a browser that cannot parse one line of it runs none of it. The
 * iPhone app's floor is iOS 16.0 (docs/ios-app.md), and WebKit before 16.4 refuses a regular
 * expression lookbehind when it reads the file: the whole app would stop at the boot screen. The
 * build does not lower regular expressions, so the source is where this is held.
 */
describe('what ships parses on the oldest WebKit the iPhone app allows', () => {
  const SRC = fileURLToPath(new URL('../src/', import.meta.url))
  const shipped = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))

  it('no regular expression in src/ uses a lookbehind', () => {
    expect(shipped.length).toBeGreaterThan(100)
    const found = shipped.filter((name) => /\(\?<[=!]/.test(readFileSync(SRC + name, 'utf8')))
    expect(found).toEqual([])
  })
})
