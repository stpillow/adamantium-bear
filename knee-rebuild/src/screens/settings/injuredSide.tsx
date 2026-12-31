import { useState } from 'react'
import { useEngineMode } from '../../app/mode.ts'
import { Button } from '../../components/Button.tsx'
import { Choice, Note, Section } from '../../components/FormParts.tsx'
import type { History } from '../../db/repo.ts'
import type { Side } from '../../schema/index.ts'
import { SIDES, sideNote, sideWords } from '../Settings.helpers.ts'
import { sideChangeAsks, sideChangeWords } from './safety.helpers.ts'

/**
 * The injured side. One tap saves it while nothing is logged; once sets or gate tests exist the other
 * knee asks first, inline, and only Yes saves. The marks show the stored side while the question is open.
 */
export function InjuredSideSection({
  side,
  history,
  saved,
  problem,
  held,
  onSave,
}: {
  side: Side
  /** Undefined while loading. */
  history: History | undefined
  saved: boolean
  problem: string | null
  /** Why the section waits, while an import or a reset writes; null otherwise. */
  held: string | null
  onSave: (side: Side) => void
}) {
  const { mode } = useEngineMode()
  const [asked, setAsked] = useState<Side | null>(null)
  // An import that already changed the side closes the question by itself, and drops it for good: a
  // later change of side must not bring it back.
  if (asked === side) setAsked(null)
  const to = asked !== null && asked !== side ? asked : null
  const words = to === null ? null : sideChangeWords(mode, side, to, (history?.gateTests.length ?? 0) > 0)

  const tap = (tapped: Side) => {
    if (tapped === side) setAsked(null)
    else if (sideChangeAsks(history)) setAsked(tapped)
    else {
      setAsked(null)
      onSave(tapped)
    }
  }

  return (
    <Section label="Injured side" saved={saved} problem={problem} held={held}>
      <div role="radiogroup" aria-label="Injured side" className="flex flex-col gap-2">
        {SIDES.map((option) => (
          <Choice key={option} label={sideWords(option)} selected={side === option} selectedWord="Injured" disabled={held !== null} onSelect={() => tap(option)} />
        ))}
      </div>
      {to !== null && words !== null ? (
        <div role="group" aria-label="Change the injured side?" className="flex flex-col gap-3">
          {words.lines.map((line) => (
            <p key={line} className="text-body text-on-dark">
              {line}
            </p>
          ))}
          <Button
            variant="primary"
            wide
            disabled={held !== null}
            onClick={() => {
              setAsked(null)
              onSave(to)
            }}
          >
            {words.yes}
          </Button>
          <Button variant="quiet" wide onClick={() => setAsked(null)}>
            {words.keep}
          </Button>
        </div>
      ) : null}
      <Note>{sideNote(mode)}</Note>
    </Section>
  )
}
