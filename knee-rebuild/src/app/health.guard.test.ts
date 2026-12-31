import { describe, expect, it } from 'vitest'

/* Apple Health is read, never written (PROGRAM-QUESTIONS 293): the plugin can do both, so this holds the app to one. */
const sources = import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
const app = Object.entries(sources).filter(([path]) => !/\.test\.tsx?$/.test(path))

describe('Apple Health is read, never written', () => {
  it('only src/app/health.ts touches the plugin', () => {
    expect(app.filter(([, s]) => /(?:from|import\()\s*['"]@capgo\/capacitor-health/.test(s)).map(([path]) => path)).toEqual(['/src/app/health.ts'])
  })
  it('nothing saves a sample, and every permission asked for is a read', () => {
    for (const [path, s] of app) expect(s, path).not.toMatch(/saveSample/)
    const asks = (sources['/src/app/health.ts'] ?? '').match(/\.requestAuthorization\(.*\)/g)
    expect(asks).toEqual(['.requestAuthorization({ read, write: [] })'])
  })
})
