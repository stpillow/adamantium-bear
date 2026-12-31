import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DoneBar } from './DoneBar.tsx'

/* The bar's order is what the end-to-end tests and the thumb rely on: the line is the last paragraph, the main button the last button. */

const base = { line: 'Leg press · set 1 of 3', label: 'Done: set 1 of 3', onPress: () => {} }

describe('DoneBar', () => {
  it('with no error or check, renders the line and the button alone', () => {
    expect(renderToStaticMarkup(createElement(DoneBar, base))).toBe(
      '<div aria-label="Done bar" class="fixed inset-x-0 bottom-0 z-10 border-t border-on-dark-faint bg-navy px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]"><div class="mx-auto flex max-w-[36rem] flex-col gap-2"><p class="text-small text-on-dark-dim wrap-anywhere">Leg press · set 1 of 3</p><button type="button" class="tap rounded-sm px-6 py-3 font-sans text-body font-medium disabled:opacity-50 bg-paper text-on-light w-full touch-manipulation">Done: set 1 of 3</button></div></div>',
    )
  })

  it('puts the check and one alert above the line and the button', () => {
    const html = renderToStaticMarkup(createElement(DoneBar, { ...base, error: 'Not saved: full. Tap again.', check: createElement('button', null, 'Change it') }))
    expect(html.match(/role="alert"/g)).toHaveLength(1)
    const at = (text: string) => html.indexOf(text)
    expect(at('Change it')).toBeLessThan(at('Not saved'))
    expect(at('Not saved')).toBeLessThan(at('Leg press'))
    expect(html.lastIndexOf('<p')).toBe(html.lastIndexOf('<p', at('Leg press')))
    expect(html.lastIndexOf('<button')).toBeGreaterThan(at('Leg press'))
  })
})
