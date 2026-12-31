import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Answer } from './Answer.tsx'

const options = [
  { value: true, label: 'Yes, or none' },
  { value: false, label: 'No, longer' },
] as const

const markup = (value: boolean | null) => renderToStaticMarkup(createElement(Answer, { label: 'Stiffness gone within 30 minutes', value, options, onChange: () => undefined }))

describe('Answer', () => {
  it('says it is not answered, with neither choice taken', () => {
    const html = markup(null)
    expect(html).toContain('not answered')
    expect(html.match(/aria-checked="false"/g)).toHaveLength(2)
  })

  it('marks the one chosen answer in words and a mark', () => {
    const html = markup(true)
    expect(html).not.toContain('not answered')
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1)
    expect(html).toContain('✓')
  })
})
