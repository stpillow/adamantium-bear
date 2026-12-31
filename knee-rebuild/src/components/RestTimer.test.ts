import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RestTimer } from './RestTimer.tsx'

const render = (startedAt: number | null) => renderToStaticMarkup(createElement(RestTimer, { startedAt, seconds: 60, hideAfterSeconds: 300, onSkip: () => {} }))

describe('RestTimer', () => {
  it('renders nothing with no rest', () => {
    expect(render(null)).toBe('')
  })

  it('counts down with Skip rest, and no live region on the ticking row', () => {
    const html = render(Date.now() - 10_000)
    expect(html).toContain('Skip rest')
    expect(html).not.toContain('over')
    expect(html).not.toContain('aria-live')
    expect(html).toContain('<span role="status" class="sr-only"></span>')
  })

  it('is gone past the hide time', () => {
    expect(render(Date.now() - 361_000)).toBe('')
  })
})
