import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SaveBar } from './SaveBar.tsx'

const markup = (over: Partial<Parameters<typeof SaveBar>[0]> = {}) =>
  renderToStaticMarkup(createElement(SaveBar, { line: 'No red flag ticked.', label: 'Save check', onPress: () => undefined, ...over }))

describe('SaveBar', () => {
  it('shows the line over the button', () => {
    const html = markup()
    expect(html).toContain('No red flag ticked.')
    expect(html).toContain('>Save check</button>')
    expect(html).not.toContain('disabled=""')
    expect(html).not.toContain('role="alert"')
  })

  it('can wait, disabled', () => {
    expect(markup({ disabled: true })).toContain('disabled=""')
  })

  it('shows a failed save as an alert', () => {
    expect(markup({ error: 'The check did not save.' })).toMatch(/role="alert"[^>]*>The check did not save\./)
  })
})
