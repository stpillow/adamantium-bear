import { useEffect, useId, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { PROGRAM } from '../../app/session.ts'
import { Button } from '../../components/Button.tsx'
import { clearProgramOverride, saveProgramOverride } from '../../db/repo.ts'
import {
  cleanCue,
  cueProblem,
  moveItem,
  overrideFor,
  removeItem,
  replaceItem,
  rewordOnLeave,
  sameEdit,
  withCueAdded,
  withPutBack,
  withSubstitutionAdded,
  type CueTyped,
  type SlotEdit,
} from '../../rules/overrides.ts'
import type { IsoDate, ProgramOverride, Slot } from '../../schema/index.ts'
import { failedWords } from '../Locations.helpers.ts'
import { RESET_ASK, SUBSTITUTION_ORDER_NOTE, addedHereWords, catalogSections, cueCountWords, editorView, exerciseName, removedWords } from '../Program.helpers.ts'
import { keepSlotDraft, type Removed } from './drafts.ts'
import { Group, LABEL, Note, Problem, PutBack, RowButton, useFlash } from './parts.tsx'

type Part = 'cues' | 'substitutions' | 'reset'

const STILL = 'the slot shows what the phone still has.'

/** A failed edit, in words: what didn't save, why, and that the slot shows what the phone still has. */
export function editFailedWords(what: string, error: unknown): string {
  return failedWords(what, error, STILL)
}

/** Saves a slot's lists as its override, or clears the override when they are program.md's (`overrideFor` decides). */
export async function saveSlotEdit(slot: Slot, next: SlotEdit, today: IsoDate): Promise<void> {
  const row = overrideFor(slot, next, today)
  if (row) await saveProgramOverride(row, PROGRAM)
  else await clearProgramOverride(slot.id)
}

/**
 * One slot's editor, inline under it (no modal): its cues (reword, add, remove, reorder) and its
 * substitutions (reorder, remove, add from the catalog). Every change saves at once as the slot's
 * override (`overrideFor` decides the row, or that the row goes); a draft sits in front of the
 * stored lists so two quick taps build on each other. "Back to program.md's" clears the slot's row.
 * `onStanding` gets the last refusal or failed save in words (null once one is answered), for the
 * slot to keep showing after Done editing closes the editor: the tap that closes it is often the
 * one that left the field and drew the refusal. `newCue` is the new-cue field's text, held by the
 * slot so that closing the editor before Add cue keeps it (the slot says so: `unaddedCueWords`).
 * `removed` is the last removal, held by the slot too: its Put it back stands in the list where the
 * removed row stood, under the thumb that tapped Remove, and outlives the editor.
 */
export function SlotEditor({
  slot,
  override,
  today,
  onStanding,
  newCue,
  onNewCue,
  removed,
  onRemoved,
}: {
  slot: Slot
  override: ProgramOverride | undefined
  today: IsoDate
  onStanding: (sentence: string | null) => void
  newCue: string
  onNewCue: Dispatch<SetStateAction<string>>
  removed: Removed | null
  onRemoved: (removed: Removed | null) => void
}) {
  const view = editorView(slot, override)
  const stored = view.edit
  const storedKey = JSON.stringify(stored)
  const storedRef = useRef(stored)
  storedRef.current = stored
  const [draft, setDraft] = useState<SlotEdit>(stored)
  const latest = useRef<SlotEdit>(stored)
  const pending = useRef(0)
  const [saved, flash] = useFlash<Part>()
  const [problem, setProblem] = useState<{ part: Part; text: string } | null>(null)
  // Counts this visit's removals, so the one just made is brought into view, never one the slot kept from before.
  const [removals, setRemovals] = useState(0)
  const [asking, setAsking] = useState(false)
  // A reword still in its field: saved if the editor goes before the field is left (the back gesture).
  const typing = useRef<CueTyped | null>(null)

  // The stored lists win once no write is in flight: an edit saved, reset, or made elsewhere.
  useEffect(() => {
    if (pending.current === 0) {
      latest.current = storedRef.current
      setDraft(storedRef.current)
    }
  }, [storedKey])

  /** Saves the next lists as the slot's override (or clears it when they are program.md's); a failure says so and puts the stored lists back. */
  const write = async (part: Part, next: SlotEdit): Promise<boolean> => {
    if (sameEdit(next, latest.current)) return true
    latest.current = next
    setDraft(next)
    setProblem(null)
    pending.current += 1
    try {
      await saveSlotEdit(slot, next, today)
      flash(part)
      return true
    } catch (e: unknown) {
      const text = editFailedWords('That edit', e)
      setProblem({ part, text })
      onStanding(text)
      if (pending.current === 1) {
        latest.current = storedRef.current
        setDraft(storedRef.current)
      }
      return false
    } finally {
      pending.current -= 1
    }
  }

  const remove = async (kind: Removed['kind'], index: number) => {
    const list = kind === 'cue' ? latest.current.cues : latest.current.substitutionIds
    const value = list[index]
    if (value === undefined) return
    const next = kind === 'cue' ? { ...latest.current, cues: removeItem(list, index) } : { ...latest.current, substitutionIds: removeItem(list, index) }
    if (await write(kind === 'cue' ? 'cues' : 'substitutions', next)) {
      onRemoved({ kind, index, value, words: removedWords(kind, kind === 'cue' ? value : exerciseName(value)) })
      setRemovals((n) => n + 1)
    }
  }

  const putBack = async () => {
    if (!removed) return
    onRemoved(null)
    // withPutBack decides where it goes and whether it can (no repeat); an edit it leaves as it was saves nothing.
    await write(removed.kind === 'cue' ? 'cues' : 'substitutions', withPutBack(slot, latest.current, removed))
  }

  const reset = async () => {
    typing.current = null
    setProblem(null)
    onRemoved(null)
    pending.current += 1
    try {
      await clearProgramOverride(slot.id)
      const written = { cues: [...slot.cues], substitutionIds: [...slot.substitutionIds] }
      latest.current = written
      setDraft(written)
      setAsking(false)
      flash('reset')
      onStanding(null)
    } catch (e: unknown) {
      const text = editFailedWords('Back to program.md’s', e)
      setProblem({ part: 'reset', text })
      onStanding(text)
    } finally {
      pending.current -= 1
    }
  }

  // Flushed once, from here and never from a row: a row unmounts on every save, move, remove and reset.
  const leave = useRef<() => void>(() => {})
  leave.current = () => {
    const typed = typing.current
    typing.current = null
    if (!typed) return
    const say = (text: string) => {
      onStanding(text)
      // The card may be gone with the screen: kept here too, so the slot says it when it is next shown.
      keepSlotDraft(slot.id, 'standing', text)
    }
    const left = rewordOnLeave(latest.current, typed)
    if (left.kind === 'refused') say(`${left.problem} Cue ${typed.index + 1} is kept as it was until it fits.`)
    else if (left.kind === 'save') void saveSlotEdit(slot, left.edit, today).catch((e: unknown) => say(editFailedWords('That edit', e)))
  }
  useEffect(() => () => leave.current(), [])

  const problemFor = (part: Part) => (problem?.part === part ? <Problem>{problem.text}</Problem> : null)
  const isEdited = view.edited.cues || view.edited.substitutions
  /** A list's rows with the removed one's Put it back standing where it stood. */
  const withRemoved = (kind: Removed['kind'], rows: ReactNode[]): ReactNode[] => {
    if (removed?.kind !== kind) return rows
    const at = Math.min(removed.index, rows.length)
    return [...rows.slice(0, at), <PutBack key="removed" words={removed.words} bringIntoView={removals} onPutBack={() => void putBack()} />, ...rows.slice(at)]
  }
  const cueRows = draft.cues.map((cue, i) => (
    <CueRow
      key={`${i}:${cue}`}
      index={i}
      count={draft.cues.length}
      cue={cue}
      onReword={(text) => void write('cues', { ...latest.current, cues: replaceItem(latest.current.cues, i, cleanCue(text)) })}
      onMove={(by) => void write('cues', { ...latest.current, cues: moveItem(latest.current.cues, i, by) })}
      onRemove={() => void remove('cue', i)}
      onRefusal={onStanding}
      onTyping={(text) => {
        typing.current = text === null ? null : { index: i, was: cue, text }
      }}
    />
  ))
  const substitutionRows = draft.substitutionIds.map((id, i) => {
    const name = exerciseName(id)
    return (
      <li key={id} className="flex flex-col gap-2">
        <p className="text-body text-on-dark wrap-anywhere">
          <span className="font-mono text-small text-on-dark-muted">{i + 1}.</span> {name}
        </p>
        <div className="grid grid-cols-3 gap-2">
          <RowButton aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => void write('substitutions', { ...latest.current, substitutionIds: moveItem(latest.current.substitutionIds, i, -1) })}>
            Up
          </RowButton>
          <RowButton
            aria-label={`Move ${name} down`}
            disabled={i === draft.substitutionIds.length - 1}
            onClick={() => void write('substitutions', { ...latest.current, substitutionIds: moveItem(latest.current.substitutionIds, i, 1) })}
          >
            Down
          </RowButton>
          <RowButton aria-label={`Remove ${name}`} onClick={() => void remove('substitution', i)}>
            Remove
          </RowButton>
        </div>
      </li>
    )
  })

  return (
    <div className="flex flex-col gap-6 rounded-sm border border-on-dark-faint p-4">
      {view.detail ? <p className="text-body text-on-dark wrap-anywhere">{view.detail}</p> : <p className="text-body text-on-dark-dim">As program.md writes it. Each change saves at once.</p>}

      <Group label="Cues" saved={saved === 'cues'}>
        {draft.cues.length === 0 ? <Note>No cues. Add one below, or go back to program.md’s.</Note> : null}
        <ol className="flex flex-col gap-4">
          {withRemoved('cue', cueRows)}
        </ol>
        <AddCue text={newCue} setText={onNewCue} onAdd={(text) => write('cues', withCueAdded(latest.current, text))} onRefusal={onStanding} />
        {problemFor('cues')}
        {view.writtenCues ? <Written heading="program.md’s cues" items={view.writtenCues} empty="program.md writes no cues for this slot." /> : null}
      </Group>

      <Group label="Substitutions, in order" saved={saved === 'substitutions'}>
        {draft.substitutionIds.length === 0 ? <Note>None. With none, nothing stands in when the gym lacks this exercise, and a back-off on bodyweight work drops a set instead.</Note> : null}
        <ol className="flex flex-col gap-3">
          {withRemoved('substitution', substitutionRows)}
        </ol>
        <Note>{SUBSTITUTION_ORDER_NOTE}</Note>
        <AddSubstitution
          slot={slot}
          edit={draft}
          onAdd={(id) => {
            onRemoved(null)
            return write('substitutions', withSubstitutionAdded(slot, latest.current, id))
          }}
          onUndo={(id) => write('substitutions', { ...latest.current, substitutionIds: removeItem(latest.current.substitutionIds, latest.current.substitutionIds.indexOf(id)) })}
        />
        {problemFor('substitutions')}
        {view.writtenSubstitutions ? <Written heading="program.md’s order" items={view.writtenSubstitutions} empty="program.md writes no substitutions for this slot." /> : null}
      </Group>

      {isEdited || saved === 'reset' ? (
        <div className="flex flex-col gap-2 border-t border-on-dark-faint pt-4">
          <span role="status" aria-live="polite" className="font-mono text-small uppercase tracking-[0.22em] text-green-bright">
            {saved === 'reset' ? '✓ Back to program.md’s' : ''}
          </span>
          {isEdited && asking ? (
            <>
              <p className="text-body text-on-dark">{RESET_ASK}</p>
              <Button variant="primary" wide onClick={() => void reset()}>
                Yes, back to program.md’s
              </Button>
              <Button variant="quiet" wide onClick={() => setAsking(false)}>
                Keep my edits
              </Button>
            </>
          ) : isEdited ? (
            <Button wide onClick={() => setAsking(true)}>
              Back to program.md’s
            </Button>
          ) : null}
          {problemFor('reset')}
        </div>
      ) : null}
    </div>
  )
}

/** One cue: reworded in place (saved when the field is left or Return is pressed), moved, or removed. */
function CueRow({
  index,
  count,
  cue,
  onReword,
  onMove,
  onRemove,
  onRefusal,
  onTyping,
}: {
  index: number
  count: number
  cue: string
  onReword: (text: string) => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
  onRefusal: (sentence: string | null) => void
  onTyping: (text: string | null) => void
}) {
  const id = useId()
  const [text, setText] = useState(cue)
  const [refusal, setShownRefusal] = useState<string | null>(null)
  const setRefusal = (sentence: string | null) => {
    if (sentence === null && refusal === null) return
    setShownRefusal(sentence)
    onRefusal(sentence)
  }
  const commit = () => {
    onTyping(null)
    if (cleanCue(text) === cue) {
      setText(cue)
      setRefusal(null)
      return
    }
    const problem = cueProblem(text)
    if (problem) {
      setRefusal(`${problem} Cue ${index + 1} is kept as it was until it fits.`)
      return
    }
    setRefusal(null)
    onReword(text)
  }
  const count200 = cueCountWords(text)
  return (
    <li className="flex flex-col gap-2">
      <label htmlFor={id} className={LABEL}>
        Cue {index + 1}
      </label>
      <textarea
        id={id}
        rows={3}
        value={text}
        enterKeyHint="done"
        onChange={(e) => {
          setText(e.target.value)
          onTyping(e.target.value)
          setRefusal(null)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          // A cue is one line: Return saves it.
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        className="tap w-full resize-y rounded-sm bg-ink px-3 py-2 text-body text-on-dark"
      />
      {count200 ? <Note>{count200}</Note> : null}
      {refusal ? <Problem>{refusal}</Problem> : null}
      <div className="grid grid-cols-3 gap-2">
        <RowButton aria-label={`Move cue ${index + 1} up`} disabled={index === 0} onClick={() => onMove(-1)}>
          Up
        </RowButton>
        <RowButton aria-label={`Move cue ${index + 1} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
          Down
        </RowButton>
        <RowButton aria-label={`Remove cue ${index + 1}`} onClick={onRemove}>
          Remove
        </RowButton>
      </div>
    </li>
  )
}

/**
 * A new cue at the end of the list; refused in words when it is empty or over 200 characters. Its
 * text is the slot's (`text`, `setText`), so it outlives the editor until it is added or cleared.
 */
function AddCue({
  text,
  setText,
  onAdd,
  onRefusal,
}: {
  text: string
  setText: Dispatch<SetStateAction<string>>
  onAdd: (text: string) => Promise<boolean>
  onRefusal: (sentence: string | null) => void
}) {
  const id = useId()
  const [refusal, setShownRefusal] = useState<string | null>(null)
  const setRefusal = (sentence: string | null) => {
    if (sentence === null && refusal === null) return
    setShownRefusal(sentence)
    onRefusal(sentence === null ? null : `${sentence} The new cue was not added.`)
  }
  const [busy, setBusy] = useState(false)
  const add = async () => {
    const problem = cueProblem(text)
    if (problem) {
      setRefusal(problem)
      return
    }
    setBusy(true)
    const submitted = text
    const ok = await onAdd(submitted)
    setBusy(false)
    // The field empties only if it still holds what was added, so text typed meanwhile stays.
    if (ok) setText((t) => (t === submitted ? '' : t))
  }
  const count200 = cueCountWords(text)
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void add()
      }}
    >
      <label htmlFor={id} className="text-body text-on-dark-dim">
        A new cue, in your words
      </label>
      <textarea
        id={id}
        rows={2}
        value={text}
        enterKeyHint="done"
        onChange={(e) => {
          setText(e.target.value)
          setRefusal(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            void add()
          }
        }}
        className="tap w-full resize-y rounded-sm bg-ink px-3 py-2 text-body text-on-dark"
      />
      {count200 ? <Note>{count200}</Note> : null}
      {refusal ? <Problem>{refusal}</Problem> : null}
      <Button type="submit" wide disabled={busy}>
        Add cue
      </Button>
    </form>
  )
}

/**
 * Add from the catalog: the slot's own pattern open, every other exercise behind one tap. Never a new
 * exercise. A row just added stays where it was tapped, as words and Undo, until the catalog closes,
 * and the page is scrolled by what the new row above pushed it, so it doesn't move under the thumb.
 */
function AddSubstitution({
  slot,
  edit,
  onAdd,
  onUndo,
}: {
  slot: Slot
  edit: SlotEdit
  onAdd: (id: string) => Promise<boolean>
  onUndo: (id: string) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [addedHere, setAddedHere] = useState<string[]>([])
  const [failed, setFailed] = useState<{ id: string; words: string } | null>(null)
  const anchor = useRef<{ el: Element; top: number } | null>(null)

  // As SlotCard does for its Edit button: what the list above gained or lost is scrolled away.
  useLayoutEffect(() => {
    const held = anchor.current
    if (!held) return
    anchor.current = null
    const moved = held.el.getBoundingClientRect().top - held.top
    if (Math.abs(moved) >= 1) window.scrollBy(0, moved)
  }, [edit.substitutionIds])

  const change = async (id: string, name: string, el: Element | null, action: 'add' | 'undo') => {
    anchor.current = el ? { el, top: el.getBoundingClientRect().top } : null
    setFailed(null)
    setBusy(true)
    // In the same tick as the write, so the row never leaves the list.
    if (action === 'add') setAddedHere((ids) => (ids.includes(id) ? ids : [...ids, id]))
    const ok = await (action === 'add' ? onAdd(id) : onUndo(id))
    if (action === 'undo' ? ok : !ok) setAddedHere((ids) => ids.filter((other) => other !== id))
    if (!ok) setFailed({ id, words: `${action === 'add' ? `Adding ${name}` : `Taking ${name} off`} did not save. The reason is under the catalog.` })
    setBusy(false)
    anchor.current = null
  }

  if (!open) {
    return (
      <Button wide aria-expanded={false} onClick={() => setOpen(true)}>
        Add a substitution
      </Button>
    )
  }
  const sections = catalogSections(slot, edit, PROGRAM.exercises, addedHere)
  const pick = (exercises: { id: string; name: string }[]) => (
    <ul className="flex flex-col gap-2">
      {exercises.map((e) => {
        const words = addedHere.includes(e.id) ? addedHereWords(e.name, edit.substitutionIds, e.id) : null
        return (
          <li key={e.id} className="flex flex-col gap-2">
            {words ? (
              <>
                {/* The words take the tapped button's place, so a double tap lands on them, not on Undo. */}
                <p role="status" className="tap flex items-center py-3 text-body text-on-dark wrap-anywhere">
                  {words}
                </p>
                <Button wide disabled={busy} aria-label={`Undo adding ${e.name}`} onClick={(event) => void change(e.id, e.name, event.currentTarget.closest('li'), 'undo')}>
                  Undo
                </Button>
              </>
            ) : (
              <Button wide className="text-left wrap-anywhere" disabled={busy} aria-label={`Add ${e.name}`} onClick={(event) => void change(e.id, e.name, event.currentTarget.closest('li'), 'add')}>
                {e.name}
              </Button>
            )}
            {failed?.id === e.id ? <Problem>{failed.words}</Problem> : null}
          </li>
        )
      })}
    </ul>
  )
  const close = () => {
    setOpen(false)
    setAddedHere([])
    setFailed(null)
  }
  return (
    <div className="flex flex-col gap-3">
      <Button variant="quiet" wide aria-expanded onClick={close}>
        Close the catalog
      </Button>
      <h5 className={LABEL}>{sections.same.heading}</h5>
      {sections.same.exercises.length > 0 ? pick(sections.same.exercises) : <Note>No other exercise of this pattern can stand in here.</Note>}
      {all ? (
        sections.others.map((group) => (
          <div key={group.heading} className="flex flex-col gap-2">
            <h5 className={LABEL}>{group.heading}</h5>
            {pick(group.exercises)}
          </div>
        ))
      ) : sections.otherCount > 0 ? (
        <Button variant="quiet" wide aria-expanded={false} onClick={() => setAll(true)}>
          Show the other {sections.otherCount} exercises
        </Button>
      ) : null}
    </div>
  )
}

/** program.md's own list, beside an edited one. */
function Written({ heading, items, empty }: { heading: string; items: readonly string[]; empty: string }) {
  return (
    <div className="flex flex-col gap-1 border-l border-on-dark-faint pl-3">
      <h5 className={LABEL}>{heading}</h5>
      {items.length === 0 ? (
        <Note>{empty}</Note>
      ) : (
        <ol className="flex flex-col gap-1 text-small text-on-dark-muted">
          {items.map((item, i) => (
            <li key={`${i}:${item}`} className="wrap-anywhere">
              {i + 1}. {item}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
