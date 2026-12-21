import { useEffect, useRef, type ReactNode } from 'react'
import { documentTitle, takeForwardArrival, useHash } from '../app/router.ts'

/**
 * Page frame: a left-aligned Fraunces title, a lead line, and the content, with the tab bar's height
 * reserved. The title can be a gym's name (the location editor), up to 60 characters and possibly one
 * word, so it wraps anywhere rather than pushing the page sideways.
 */
export function Screen({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const hash = useHash()
  // Each screen names itself in the document title (WCAG 2.4.2), so the app switcher, history and a screen reader tell them apart.
  useEffect(() => {
    document.title = documentTitle(title)
  }, [title])
  // A new screen starts at its top when it was reached by a tap (the back gesture keeps the browser's own
  // place), and focus moves to its heading, so a screen reader says where it landed and the keyboard starts
  // there, not on the tab that was tapped (WCAG 2.4.3; the heading takes focus by script only, never by Tab).
  // Once per address, not once per mount: first run's steps and a previewed day's neighbours are one
  // screen that stays mounted while the address changes under it.
  useEffect(() => {
    if (takeForwardArrival()) window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [hash])
  return (
    <main className="mx-auto flex min-h-dvh max-w-[36rem] flex-col gap-6 px-4 pb-28 pt-8">
      <header className="flex flex-col gap-2">
        <h1 ref={heading} tabIndex={-1} className="font-display text-h2 text-on-dark wrap-anywhere">{title}</h1>
        {lead ? <p className="text-body text-on-dark-dim">{lead}</p> : null}
      </header>
      {children}
    </main>
  )
}
