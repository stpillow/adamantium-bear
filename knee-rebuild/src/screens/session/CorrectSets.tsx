import { useState } from 'react'
import { Button } from '../../components/Button.tsx'
import { PAIN_SCALE, RPE_SCALE, ScalePicker } from '../../components/ScalePicker.tsx'
import { Stepper } from '../../components/Stepper.tsx'
import { correctSession } from '../../db/repo.ts'
import { exerciseById } from '../../program/program.ts'
import { effectiveSlot } from '../../rules/effectiveSlot.ts'
import type { EngineMode } from '../../rules/engineMode.ts'
import { painRewriteAllowed, type Draft } from '../../rules/prefill.ts'
import type { SessionTemplate, SetLog, Side, StopReason, Workout } from '../../schema/index.ts'
import { countLabel, countStep, draftFromSet, loadLabel, loadMax, loadStep, showsLoad } from '../SessionRunner.helpers.ts'
import {
  CORRECT_INTRO,
  CORRECT_LABEL,
  ONLY_SET_WORDS,
  correctionChange,
  correctionGroups,
  correctionSavedWords,
  liftWords,
  maxPainAfter,
  sharedPainWords,
  type CorrectionRow,
} from './Correction.helpers.ts'
import { StopEditor } from './StopEditor.tsx'

/** One logged set opened for correction, directly under its row. */
function SetEditor({
  row,
  sets,
  painPerSet,
  busy,
  error,
  onSave,
  onRemove,
  onBack,
}: {
  row: CorrectionRow
  sets: readonly SetLog[]
  painPerSet: boolean
  busy: boolean
  /** The last write's failure, said beside the button that was tapped. */
  error: string | null
  onSave: (draft: Draft, stop: StopReason | null) => void
  onRemove: () => void
  onBack: () => void
}) {
  const { set, slot: planned, repUnit } = row
  const [draft, setDraft] = useState<Draft>(() => draftFromSet(set))
  const [confirmRemove, setConfirmRemove] = useState(false)
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }))
  const exercise = exerciseById(set.exerciseId)
  const slot = planned ? effectiveSlot(planned, exercise) : null
  const own = sets.filter((s) => s.slotId === set.slotId && s.exerciseId === set.exerciseId)
  const shared = !painPerSet && painRewriteAllowed(own)
  const stop = set.stopped ? (set.stopReason ?? 'other') : null
  const only = sets.length === 1
  return (
    <div aria-label={`Correcting set ${set.setNumber}`} className="flex flex-col gap-4 py-3">
      {showsLoad(exercise) ? (
        // No gym is opened for a summary, so today's rack never clamps what was held that day.
        <Stepper label={loadLabel(exercise)} value={draft.load} step={loadStep(exercise)} min={0} max={loadMax(exercise, 2000)} onChange={(v) => patch({ load: v })} />
      ) : null}
      {draft.heightIn !== undefined ? (
        <Stepper label="Step height" unit="in" value={draft.heightIn} step={exercise.heightIncrementIn ?? 2} min={2} max={24} onChange={(v) => patch({ heightIn: v })} />
      ) : null}
      <Stepper label={countLabel(repUnit)} value={draft.count} step={countStep(repUnit)} min={0} max={600} onChange={(v) => patch({ count: v })} />
      {set.rpe !== undefined || slot?.rpeTarget !== undefined || showsLoad(exercise) ? (
        <ScalePicker label="RPE" value={draft.rpe} options={RPE_SCALE} onChange={(v) => patch({ rpe: v })} />
      ) : null}
      <ScalePicker label={shared ? 'Pain, this exercise' : 'Pain, this set'} value={draft.pain} options={PAIN_SCALE} onChange={(v) => patch({ pain: v })} />
      {shared && own.length > 1 ? <p className="text-small text-on-dark-dim">{sharedPainWords(own.length)}</p> : null}
      {stop !== null ? (
        <StopEditor
          reason={set.stopReason}
          liftLabel={draft.count === 0 && only ? null : liftWords(draft.count)}
          busy={busy}
          onReason={(r) => onSave(draft, r)}
          onLift={() => onSave(draft, null)}
        />
      ) : null}
      <Button variant="primary" wide disabled={busy} onClick={() => onSave(draft, stop)}>
        Save set {set.setNumber}
      </Button>
      {error ? (
        <p role="alert" className="text-body text-on-dark wrap-anywhere">
          {error}
        </p>
      ) : null}
      <Button variant="quiet" onClick={onBack}>
        Back without saving
      </Button>
      <div className="border-t border-on-dark-faint pt-3">
        {only ? (
          <p className="text-small text-on-dark-dim">{ONLY_SET_WORDS}</p>
        ) : confirmRemove ? (
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={onRemove}>
              Yes, remove set {set.setNumber}
            </Button>
            <Button variant="quiet" onClick={() => setConfirmRemove(false)}>
              Keep it
            </Button>
          </div>
        ) : (
          <Button variant="quiet" onClick={() => setConfirmRemove(true)}>
            Remove this set
          </Button>
        )}
      </div>
    </div>
  )
}

/** Correct a logged set of a finished or ended session, without reopening it. */
export function CorrectSets({
  mode,
  workout,
  template,
  sets,
  injuredSide,
  painPerSet,
}: {
  mode: EngineMode
  workout: Workout
  template: SessionTemplate
  sets: readonly SetLog[]
  injuredSide: Side
  painPerSet: boolean
}) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  function select(id: string | null) {
    setSelected(id)
    setError(null)
    setSaved(false)
  }

  async function write(change: { put: SetLog[]; remove: string[] }) {
    setBusy(true)
    setError(null)
    try {
      const after = sets.filter((s) => !change.remove.includes(s.id)).map((s) => change.put.find((p) => p.id === s.id) ?? s)
      await correctSession(workout.id, change, maxPainAfter(workout.maxPainDuring, sets, after))
      setSelected(null)
      setSaved(true)
    } catch (e) {
      setError(`Not saved: ${e instanceof Error ? e.message : String(e)}. Tap again.`)
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <Button className="self-start" onClick={() => setOpen(true)}>
        {CORRECT_LABEL}
      </Button>
    )
  }
  return (
    <section aria-label={CORRECT_LABEL} className="flex flex-col gap-3 rounded-md bg-navy-lift p-4">
      <p className="text-body text-on-dark">{CORRECT_INTRO}</p>
      {saved ? (
        <p role="status" className="text-small text-on-dark">
          {correctionSavedWords(mode)}
        </p>
      ) : null}
      {correctionGroups(template, sets, injuredSide).map((group) => (
        <div key={group.key} className="flex flex-col">
          <p className="text-body text-on-dark">
            <span className="font-mono text-small text-on-dark-muted">{group.label}</span> {group.name}
          </p>
          {group.rows.map((row) => {
            const on = selected === row.set.id
            return (
              <div key={row.set.id} className="flex flex-col">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => select(on ? null : row.set.id)}
                  className={`tap w-full border-b border-on-dark-faint py-2 text-left text-small ${on ? 'text-on-dark underline underline-offset-4' : 'text-on-dark-dim'}`}
                >
                  <span aria-hidden="true">{row.set.stopped ? '– ' : '✓ '}</span>
                  {row.words}
                </button>
                {on ? (
                  <SetEditor
                    key={row.set.id}
                    row={row}
                    sets={sets}
                    painPerSet={painPerSet}
                    busy={busy}
                    error={error}
                    onSave={(draft, stop) => void write(correctionChange({ original: row.set, sets, draft, stop, painPerSet }))}
                    onRemove={() => void write({ put: [], remove: [row.set.id] })}
                    onBack={() => select(null)}
                  />
                ) : null}
              </div>
            )
          })}
        </div>
      ))}
      <Button
        variant="quiet"
        onClick={() => {
          select(null)
          setOpen(false)
        }}
      >
        Close
      </Button>
    </section>
  )
}
