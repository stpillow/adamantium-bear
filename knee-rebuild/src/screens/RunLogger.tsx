import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react'
import { useEngineMode } from '../app/mode.ts'
import { navigate } from '../app/router.ts'
import { PROGRAM, availableAt } from '../app/session.ts'
import { IS_IOS_APP } from '../app/shell.ts'
import { takeDraft } from '../app/strava.ts'
import { useToday } from '../app/today.ts'
import { Button } from '../components/Button.tsx'
import { NumberField } from '../components/NumberField.tsx'
import { PAIN_SCALE, RPE_1_10, ScalePicker } from '../components/ScalePicker.tsx'
import { Screen } from '../components/Screen.tsx'
import { Stepper } from '../components/Stepper.tsx'
import { Tap } from '../components/Tap.tsx'
import type { EngineMode } from '../rules/engineMode.ts'
import { useActiveLocation, useHistory, useHrSettings, useLocations, useSettings } from '../db/hooks.ts'
import { addRun, deleteRun, type History } from '../db/repo.ts'
import { runSwapGym } from '../rules/gymDay.ts'
import { listedLocations, locationIdOf } from '../rules/locations.ts'
import { canAttach, sameDayRuns } from '../rules/sameDayRuns.ts'
import type { IsoDate, Location, Run, RunType, Settings } from '../schema/index.ts'
import { noSwapSuggestedWords, runLabel } from './Today.helpers.ts'
import { lateCheckOffer } from './MorningCheck.helpers.ts'
import {
  MILES_MAX,
  MILES_STEP,
  MINUTES_MAX,
  MINUTES_STEP,
  SECONDS_MAX,
  joinTime,
  splitTime,
  RUN_TYPES,
  attachWords,
  attachedForm,
  changedWords,
  dateChoices,
  dateLostWords,
  dayChoiceWords,
  dayChoicesNote,
  dayLine,
  editLead,
  errorWords,
  formFromRun,
  hrLoadWords,
  hrProblem,
  hrProblemWords,
  isSwapType,
  leadWords,
  loggedDate,
  loggedWords,
  loggerView,
  newRunId,
  moreFilled,
  noSuggestionWords,
  noTimeWords,
  notSavedWords,
  painRequiredWords,
  openForm,
  reasonSentence,
  resolveForm,
  rpeNote,
  rowerCue,
  rowerCueFor,
  runPlanWords,
  runRow,
  runRowMore,
  sameDayWords,
  savedNoTimeWords,
  saveLine,
  saveWords,
  stravaProblem,
  suggestionHead,
  swapGymNote,
  takeSwapWords,
  toRun,
  typeDetail,
  weekLine,
  type LoggerView,
  type RunEntry,
  type RunForm,
} from './RunLogger.helpers.ts'
import { clearRunDraft, openingEntry, readRunDraft, restoredWords, takeRunAsk, writeRunDraft } from './RunDraft.helpers.ts'

const TITLE = 'Log a run'
const LABEL = 'font-mono text-small font-normal uppercase tracking-[0.22em] text-on-dark-muted'
const HEADING = 'font-sans text-h3 font-medium text-on-dark'

type FormView = Extract<LoggerView, { kind: 'form' }>

const ROWER_CUE = rowerCue(PROGRAM.running.rules)

/**
 * One run, one hand, under ten seconds: the type preselected from the day's session, the engine's
 * suggestion in words (a swap is offered, never switched to), miles, minutes, effort (RPE 1 to 10), max pain, the
 * strides and tempo toggles, a Strava link and a note, with the week's miles against its target
 * updating as you type. Every decision comes from src/rules through loggerView; this file renders.
 */
export function RunLogger() {
  const today = useToday()
  const settings = useSettings()
  const history = useHistory()
  // A swap logged for today is at the gym Today plans for; one for an earlier day, at the gym picked or preset for that day (M4b).
  const activeLocation = useActiveLocation()
  const locations = useLocations()

  if (settings === undefined || history === undefined || activeLocation === undefined || locations === undefined || (settings !== null && activeLocation === null)) {
    return (
      <Screen title={TITLE} lead="Opening storage…">
        <p className="text-body text-on-dark-dim">This week’s runs and the mileage plan load from the phone.</p>
      </Screen>
    )
  }
  if (settings === null || activeLocation === null) {
    return (
      <Screen title={TITLE} lead="This phone isn’t set up yet.">
        <Button wide onClick={() => navigate({ name: 'welcome' })}>
          Set up
        </Button>
      </Screen>
    )
  }
  return <Logger today={today} settings={settings} history={history} active={activeLocation} locations={locations} />
}

function Logger({ today, settings, history, active, locations }: { today: IsoDate; settings: Settings; history: History; active: Location; locations: Location[] }) {
  // The date is pinned when the logger opens: useToday() moves at midnight, and the form must not move with it.
  // Opened from the Strava screen, the form starts from that activity (max pain still to rate); else from
  // what Week asked for, else the draft kept when the screen was last left, else empty for today.
  const [opened] = useState(() => {
    const dates = dateChoices(today, settings.startDate)
    const kept = readRunDraft(window.localStorage, { today, dates, runs: history.runs })
    return openingEntry({ handed: takeDraft(), ask: takeRunAsk(), kept, today, dates, runs: history.runs })
  })
  const [entry, setEntry] = useState<RunEntry>({ form: opened.form, editing: opened.editing, touched: opened.touched })
  const [restored, setRestored] = useState(opened.restored)
  const { form } = entry
  // Day and Type show the chosen value until asked; More details follows what is in it until its button is tapped.
  const [dayOpen, setDayOpen] = useState(false)
  const [typeOpen, setTypeOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState<boolean | null>(null)
  // After a pick the list closes and focus lands on the row's own button, once that button is there.
  const dayButton = useRef<HTMLButtonElement>(null)
  const typeButton = useRef<HTMLButtonElement>(null)
  const focusNext = useRef<'day' | 'type' | null>(null)
  useEffect(() => {
    const button = focusNext.current === 'day' ? dayButton.current : focusNext.current === 'type' ? typeButton.current : null
    if (!button) return
    focusNext.current = null
    button.focus({ preventScroll: true })
  })
  const [saved, setSaved] = useState<Run | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Shawn's max and resting HR (metrics phase 2): only the saved screen's HR-load line reads them here.
  const hrSettings = useHrSettings()
  const { mode } = useEngineMode()

  // Kept on every change, so leaving the screen or a reload loses nothing; never once it is saved.
  useEffect(() => {
    if (saved === null) writeRunDraft(window.localStorage, entry, today)
  }, [entry, saved, today])

  // A swap is judged and stored at the gym it was done at: today's at the active gym; an earlier day's
  // at the gym picked for it, else that day's lift's gym, else the active one (runSwapGym).
  const listed = listedLocations(locations)
  const editedRun = entry.editing === null ? null : (history.runs.find((r) => r.id === entry.editing) ?? null)
  // An edit holds the run's own day; while it is unsaved the run's old values stay out of the week's sums.
  const editingView = entry.editing === null ? undefined : { date: form.date ?? today, without: saved ? null : entry.editing }
  const date = editingView?.date ?? loggedDate(today, settings.startDate, form.date)
  const stored = editedRun && isSwapType(editedRun.type) ? locationIdOf(editedRun) : null
  const gymId = runSwapGym({ date, today, activeId: active.id, listed, workouts: history.workouts, picked: form.gymPick, stored })
  // Every gym, so an archived one an edited swap was done at keeps its name.
  const location = locations.find((l) => l.id === gymId) ?? active
  const gym = { name: location.name, available: availableAt({ location, kit: settings.kit }) }
  const view = loggerView({ mode, today, picked: { date: form.date, type: form.type }, settings, history, program: PROGRAM, gym, ...(editingView ? { editing: editingView } : {}) })
  if (view.kind === 'before-start') {
    return (
      <Screen title={TITLE} lead={view.line}>
        <p className="text-body text-on-dark-dim">Runs log from the first day of the program.</p>
        <Button wide onClick={() => navigate({ name: 'today' })}>
          Today
        </Button>
      </Screen>
    )
  }

  // Every change of what the form holds starts at the top, with the last save and its error gone.
  const openEntry = (next: RunEntry) => {
    setEntry(next)
    setRestored(false)
    setDayOpen(false)
    setTypeOpen(false)
    setMoreOpen(null)
    setError(null)
    setSaved(null)
    window.scrollTo(0, 0)
  }
  // Start over, Cancel, Log another run and Edit all leave the typed form behind, so its draft goes with it.
  const openFresh = () => {
    clearRunDraft(window.localStorage)
    openEntry({ form: openForm(today), editing: null, touched: false })
  }
  const startEdit = (run: Run) => {
    clearRunDraft(window.localStorage)
    openEntry({ form: formFromRun(run), editing: run.id, touched: false })
  }

  // Removing the run just logged goes back to the form as it was typed, so it can be corrected and saved again as a new run.
  const onRemoved = (id: string) => {
    if (saved?.id !== id) return
    setSaved(null)
    setEntry((e) => ({ ...e, editing: null, touched: true }))
  }

  if (saved) {
    const hrLine = hrLoadWords(saved, hrSettings ?? null)
    const noTime = savedNoTimeWords(saved)
    // The run just saved may not be in the live history yet; the offer reads it either way (Batch D).
    const late = lateCheckOffer({ date: saved.date, today, startDate: settings.startDate, history: { ...history, runs: [...history.runs.filter((r) => r.id !== saved.id), saved] } })
    return (
      <Screen title={TITLE} lead={(entry.editing === null ? loggedWords : changedWords)(mode, saved, today, history.morningChecks, late !== null)}>
        {/* The HR load (TRIMP) beside the sRPE words, only when the run and Settings can compute one; absent says nothing, never 0. */}
        {hrLine ? <p className="text-body text-on-dark">{hrLine}</p> : null}
        <p role="status" className="text-body text-on-dark">
          {weekLine(view.summary, null)}
        </p>
        {noTime ? <p className="text-body text-on-dark">{noTime}</p> : null}
        <div className="flex flex-col gap-3">
          {noTime ? (
            <Button wide onClick={() => startEdit(saved)}>
              Add the time
            </Button>
          ) : null}
          {late ? (
            <Button wide onClick={() => navigate({ name: 'morning', date: late.morning })}>
              {late.label}
            </Button>
          ) : null}
          <Button variant="primary" wide onClick={() => navigate({ name: 'today' })}>
            Today
          </Button>
          <Button wide onClick={() => navigate({ name: 'week' })}>
            Week
          </Button>
          <Button variant="quiet" wide onClick={openFresh}>
            Log another run
          </Button>
        </div>
        <WeekRuns runs={view.weekRuns} asks={false} onEdit={startEdit} onRemoved={onRemoved} />
      </Screen>
    )
  }

  const resolved = resolveForm(form, view)
  // program.md's rower cue, verbatim, when the rower swap is the morning's call here or the type picked (design section 7).
  const cue = rowerCueFor(view, ROWER_CUE)
  const editing = entry.editing !== null
  const untimed = noTimeWords(resolved)
  // Stated, never blocked: two runs in a day are legitimate.
  const sameDay = editing || view.dateLost ? [] : sameDayRuns(history.runs, view.date)
  const alreadyWords = sameDayWords(sameDay, view.date, today)
  const draft = toRun(resolved, entry.editing ?? newRunId(resolved.date, history.runs.map((r) => r.id)), gymId)
  const set = (patch: Partial<RunForm>) => setEntry((e) => ({ ...e, touched: true, form: { ...e.form, ...patch } }))

  const pickDate = (date: IsoDate) => {
    set({ date })
    setDayOpen(false)
    focusNext.current = 'day'
  }
  const pickType = (type: RunType) => {
    set({ type })
    setTypeOpen(false)
    focusNext.current = 'type'
  }
  // A field under More details that is being changed stays open, and one that blocks Save is never hidden.
  const filled = moreFilled(form)
  const moreShown = stravaProblem(form.stravaUrl) !== null || hrProblem(form.avgHr, form.maxHr) !== null || (moreOpen ?? filled.length > 0)
  const setMore = (patch: Partial<RunForm>) => {
    set(patch)
    setMoreOpen(true)
  }

  async function save() {
    if (!draft.ok) return
    setSaving(true)
    setError(null)
    try {
      await addRun(draft.run)
    } catch (e) {
      setError(notSavedWords(editing, e))
      setSaving(false)
      return
    }
    setSaving(false)
    clearRunDraft(window.localStorage)
    setSaved(draft.run)
    window.scrollTo(0, 0)
  }

  return (
    <Screen title={editing ? 'Edit a run' : TITLE} lead={editing ? editLead(view.date) : leadWords(view)}>
      {view.stop ? <StopBlock headline={view.stop.headline} items={view.stop.items} /> : null}

      {restored && !view.dateLost ? (
        editing ? (
          <p role="status" className="text-body text-on-dark">
            Your changes to this run aren’t saved yet.
          </p>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p role="status" className="text-body text-on-dark">
              {restoredWords(form.date ?? today, today)}
            </p>
            <Button variant="quiet" onClick={openFresh}>
              Start over
            </Button>
          </div>
        )
      ) : null}

      {editing ? (
        <Section label="Day">
          <Note>The day can’t be changed here. If it was another day, remove this run and log it on the right one.</Note>
        </Section>
      ) : view.dates.length > 1 || view.dateLost ? (
        view.dateLost ? (
          <Section label="Day">
            <p role="alert" className="text-body text-on-dark">
              {dateLostWords(view.dateLost)}
            </p>
            <DayChoices dates={view.dates} chosen={null} today={today} mode={mode} onPick={pickDate} />
          </Section>
        ) : (
          <Picked
            label="Day"
            value={dayLine(view.date, today)}
            change="Change day"
            close="Close the days"
            open={dayOpen}
            onToggle={() => setDayOpen(!dayOpen)}
            buttonRef={dayButton}
          >
            {dayOpen ? <DayChoices dates={view.dates} chosen={view.date} today={today} mode={mode} onPick={pickDate} /> : view.date !== today ? <Note>{dayChoicesNote(mode)}</Note> : null}
          </Picked>
        )
      ) : null}

      {alreadyWords ? (
        <section aria-label="Already logged" className="flex flex-col gap-3">
          <p role="status" className="text-body text-on-dark wrap-anywhere">
            {alreadyWords}
          </p>
          {sameDay
            .filter((run) => canAttach(run, { type: resolved.type, stravaUrl: resolved.stravaUrl }))
            .map((run) => (
              <Button key={run.id} wide onClick={() => openEntry({ form: attachedForm(run, form), editing: run.id, touched: true })}>
                {attachWords(run)}
              </Button>
            ))}
        </section>
      ) : null}

      {view.type === null ? (
        <Section label="Type">
          <TypeChoices view={view} onPick={pickType} />
          {cue ? <p className="text-body text-on-dark-dim">{cue}</p> : null}
        </Section>
      ) : (
        <Picked
          label="Type"
          value={runLabel(view.type)}
          detail={typeDetail(view.type, view)}
          change="Change type"
          close="Close the types"
          open={typeOpen}
          onToggle={() => setTypeOpen(!typeOpen)}
          buttonRef={typeButton}
        >
          {typeOpen ? <TypeChoices view={view} onPick={pickType} /> : null}
          {cue ? <p className="text-body text-on-dark-dim">{cue}</p> : null}
        </Picked>
      )}

      {resolved.swap && view.date !== today && listed.length > 1 ? (
        <Section label="Gym for a swap">
          <div role="radiogroup" aria-label="Gym for a swap" className="flex flex-col gap-2">
            {listed.map((l) => (
              <Choice key={l.id} label={l.name} selected={l.id === gymId} onSelect={() => set({ gymPick: { date: view.date, locationId: l.id } })} />
            ))}
          </div>
          <Note>{swapGymNote(view.date, location.name)}</Note>
        </Section>
      ) : null}

      {/* An edit is of what was done: nothing is suggested against it. */}
      {editing ? null : view.written ? <WrittenBlock note={view.written.note} /> : <SuggestionBlock view={view} today={today} onTake={(type) => set({ type })} />}

      <Section label="Distance and time">
        {resolved.swap ? (
          <p className="text-body text-on-dark-dim">A swap is logged as 0 miles: it counts as the session and adds no miles. Its time is what it measures, so set it to save.</p>
        ) : (
          <Stepper label="Distance" unit="miles" decimal step={MILES_STEP} min={0} max={MILES_MAX} value={resolved.miles} onChange={(miles) => set({ miles })} />
        )}
        <p role="status" aria-live="polite" className="text-body text-on-dark">
          {weekLine(view.summary, { type: resolved.type, miles: resolved.miles })}
        </p>
        <Stepper label="Minutes" step={MINUTES_STEP} min={0} max={MINUTES_MAX} value={splitTime(resolved.minutes).minutes} onChange={(m) => set({ minutes: joinTime(m, splitTime(resolved.minutes).seconds) })} />
        <Stepper label="Seconds" step={1} min={0} max={SECONDS_MAX} value={splitTime(resolved.minutes).seconds} onChange={(s) => set({ minutes: joinTime(splitTime(resolved.minutes).minutes, s) })} />
        {untimed ? <Note>{untimed}</Note> : null}
      </Section>

      <Section label="Effort">
        <ScalePicker label="Effort (RPE)" value={resolved.rpe} options={RPE_1_10} onChange={(rpe) => set({ rpe })} />
        <Note>{rpeNote(resolved.rpe)}</Note>
      </Section>

      <Section label="Pain">
        <ScalePicker label="Max pain during the run" value={resolved.maxPain} options={PAIN_SCALE} onChange={(maxPain) => set({ maxPain })} />
        <Note>{painRequiredWords(mode)}</Note>
      </Section>

      {resolved.swap ? null : (
        <Section label="Strides and tempo">
          <Tap label="Strides" value={resolved.strides} onChange={(strides) => set({ strides })} />
          <Tap label="Tempo segment" value={resolved.tempo} onChange={(tempo) => set({ tempo })} />
          {!editing && view.suggestion && (view.suggestion.strides || view.suggestion.tempo) ? <Note>Preset from the suggestion; tap to change.</Note> : null}
        </Section>
      )}

      <Button wide aria-expanded={moreShown} onClick={() => setMoreOpen(!moreShown)}>
        {moreShown ? 'Hide more details' : filled.length > 0 ? `More details · filled in: ${filled.join(', ')}` : 'More details: heart rate, Strava link, note'}
      </Button>
      {moreShown ? (
        <>
          <Section label="Heart rate">
            <NumberField label="Average" unit="bpm" placeholder="—" value={resolved.avgHr} onChange={(avgHr) => setMore({ avgHr })} />
            <NumberField label="Max" unit="bpm" placeholder="—" value={resolved.maxHr} onChange={(maxHr) => setMore({ maxHr })} />
            <Note>Optional, from a watch. Leave empty for no heart rate; it never blocks Save. Filled in when {IS_IOS_APP ? 'an Apple Health workout' : 'a Strava activity'} has it.</Note>
            {hrProblemWords(resolved.avgHr, resolved.maxHr) ? (
              <p role="alert" className="text-body text-on-dark">
                {hrProblemWords(resolved.avgHr, resolved.maxHr)}
              </p>
            ) : null}
          </Section>

          <StravaField value={resolved.stravaUrl} onChange={(stravaUrl) => setMore({ stravaUrl })} />

          <NoteField value={resolved.notes} onChange={(notes) => setMore({ notes })} />
        </>
      ) : null}

      <SaveBar line={saveLine(resolved, sameDay.length)} error={error}>
        <Button variant="primary" wide disabled={!draft.ok || saving} onClick={() => void save()}>
          {saving ? 'Saving…' : !draft.ok ? draft.blocker : editing ? 'Save changes' : saveWords(resolved.date, today)}
        </Button>
      </SaveBar>

      {editing ? (
        <Button variant="quiet" wide disabled={saving} onClick={openFresh}>
          Cancel, keep it as it was
        </Button>
      ) : (
        <WeekRuns runs={view.weekRuns} asks={entry.touched} onEdit={startEdit} onRemoved={onRemoved} />
      )}
    </Screen>
  )
}

/** A short mono label over a group. */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex flex-col gap-3">
      <h2 className={LABEL}>{label}</h2>
      {children}
    </section>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-small text-on-dark-muted">{children}</p>
}

/** A group collapsed to its chosen value, with the button that opens the choices under it. */
function Picked({
  label,
  value,
  detail,
  change,
  close,
  open,
  onToggle,
  buttonRef,
  children,
}: {
  label: string
  value: string
  detail?: string | undefined
  change: string
  close: string
  open: boolean
  onToggle: () => void
  buttonRef: Ref<HTMLButtonElement>
  children: ReactNode
}) {
  const words = open ? close : change
  return (
    <Section label={label}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="min-w-0 text-body text-on-dark wrap-anywhere">
          ✓ {value}
          {detail ? <span className="text-small text-on-dark-muted"> · {detail}</span> : null}
        </span>
        <Button ref={buttonRef} variant="quiet" aria-expanded={open} aria-label={`${words}, ${value} is chosen`} onClick={onToggle}>
          {words}
        </Button>
      </div>
      {children}
    </Section>
  )
}

function DayChoices({ dates, chosen, today, mode, onPick }: { dates: IsoDate[]; chosen: IsoDate | null; today: IsoDate; mode: EngineMode; onPick: (date: IsoDate) => void }) {
  return (
    <>
      <div role="radiogroup" aria-label="Day" className="grid grid-cols-4 gap-2">
        {dates.map((date) => (
          <Choice key={date} compact label={dayChoiceWords(date, today)} selected={chosen === date} onSelect={() => onPick(date)} />
        ))}
      </div>
      <Note>{dayChoicesNote(mode)}</Note>
    </>
  )
}

function TypeChoices({ view, onPick }: { view: FormView; onPick: (type: RunType) => void }) {
  return (
    <div role="radiogroup" aria-label="Type" className="flex flex-col gap-2">
      {RUN_TYPES.map((type) => (
        <Choice key={type} label={runLabel(type)} detail={typeDetail(type, view)} selected={view.type === type} onSelect={() => onPick(type)} />
      ))}
    </div>
  )
}

/**
 * Save, always in reach: stuck above the tab bar (its 44px and the home indicator) while the form
 * scrolls, and at rest after the last field, so it never covers the end of the page.
 */
function SaveBar({ line, error, children }: { line: string; error: string | null; children: ReactNode }) {
  return (
    <div aria-label="Save bar" role="group" className="sticky bottom-[calc(44px+env(safe-area-inset-bottom))] -mx-4 flex flex-col gap-2 border-t border-on-dark-faint bg-navy px-4 py-3">
      {error ? (
        <p role="alert" className="text-body text-on-dark">
          {error}
        </p>
      ) : null}
      <p className="text-small text-on-dark-dim wrap-anywhere">{line}</p>
      {children}
    </div>
  )
}

/** One of several choices: the chosen one says so with a mark and a word, never by color alone. */
function Choice({ label, selected, onSelect, detail, compact = false }: { label: string; selected: boolean; onSelect: () => void; detail?: string | undefined; compact?: boolean }) {
  const mark = <span className="shrink-0 whitespace-nowrap font-mono text-small uppercase tracking-[0.22em]">{selected ? (compact ? '✓' : '✓ Chosen') : '○'}</span>
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`tap flex w-full items-center rounded-sm border py-3 text-body ${compact ? 'justify-center gap-1 px-2' : 'justify-between gap-4 px-4 text-left'} ${
        selected ? 'border-paper bg-navy-lift text-on-dark' : 'border-on-dark-faint bg-transparent text-on-dark-dim'
      }`}
    >
      {compact ? (
        <>
          {mark}
          <span>{label}</span>
        </>
      ) : (
        <>
          {/* A swap's detail names the gym ("Not at …"), up to 60 characters in one word: it wraps inside the row. */}
          <span className="min-w-0 wrap-anywhere">
            {label}
            {detail ? <span className="text-small text-on-dark-muted"> · {detail}</span> : null}
          </span>
          {mark}
        </>
      )}
    </button>
  )
}

/** Rule 9: the stop message leads; a run that happened still logs, and nothing is suggested. */
function StopBlock({ headline, items }: { headline: string; items: string[] }) {
  return (
    <section aria-label="Red flag" className="flex flex-col gap-3">
      <h2 className={HEADING}>{headline}</h2>
      <ul className="flex list-disc flex-col gap-1 pl-6">
        {items.map((item) => (
          <li key={item} className="text-body text-on-dark-dim">
            {item}
          </li>
        ))}
      </ul>
      <p className="text-body text-on-dark">Progression is suspended until this is cleared in Settings, with a note. A run you did still logs here.</p>
    </section>
  )
}

/** Tester mode (M-U3): program.md's own note for the day, as written; nothing is suggested or preset. */
function WrittenBlock({ note }: { note: string | null }) {
  return (
    <Section label="As written">
      <p className="text-body text-on-dark-dim">{note ?? 'program.md writes no note for this day.'} Log what you did.</p>
    </Section>
  )
}

/**
 * suggestRun's miles and reasons in words; a suggested swap is one tap away and never taken for you.
 * A hold or back-off morning names the first swap at the gym; with neither machine there nothing is
 * suggested, the block says so, and every type still logs (Shawn's Nov 1 answer 7).
 */
function SuggestionBlock({ view, today, onTake }: { view: FormView; today: IsoDate; onTake: (type: RunType) => void }) {
  const { suggestion } = view
  if (!suggestion) {
    return (
      <Section label="Suggested">
        <p className="text-body text-on-dark-dim">{noSuggestionWords(view, today)}</p>
      </Section>
    )
  }
  const swapTaken = isSwapType(view.type)
  const { swapCall } = view
  const neitherHere = swapCall?.kind === 'neither'
  return (
    <Section label="Suggested">
      <p className="text-lead text-on-dark wrap-anywhere">{suggestionHead(suggestion, view)}</p>
      {neitherHere ? <p className="text-body text-on-dark">{noSwapSuggestedWords(view.morning)} Every type still logs.</p> : null}
      {suggestion.swapSuggested ? <p className="text-body text-on-dark-dim">If you run it anyway: {runPlanWords(suggestion)}.</p> : null}
      {suggestion.miles === null ? <p className="text-body text-on-dark-dim">No miles are suggested: {view.summary.target.reason}.</p> : null}
      {!neitherHere && suggestion.reasons.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {suggestion.reasons.map((reason) => (
            <li key={reason} className="text-body text-on-dark-dim">
              {reasonSentence(reason)}
            </li>
          ))}
        </ul>
      ) : null}
      {swapCall?.kind === 'take' ? (
        swapTaken ? (
          <p className="text-body text-on-dark">Swap taken. It counts as the session and adds no miles.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-body text-on-dark">{runLabel(view.type ?? suggestion.type)} stays chosen unless you take a swap.</p>
            <Button wide onClick={() => onTake(swapCall.type)}>
              {takeSwapWords(swapCall.type)}
            </Button>
          </div>
        )
      ) : null}
    </Section>
  )
}

/** Optional; the schema decides what is a Strava link, and its refusal is said in words. */
function StravaField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId()
  const problem = stravaProblem(value)
  return (
    <Section label="Strava link">
      <label htmlFor={id} className="text-body text-on-dark-dim">
        Optional. The activity’s strava.com address.
      </label>
      <input
        id={id}
        type="url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="https://www.strava.com/activities/…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="tap w-full rounded-sm bg-ink px-3 text-body text-on-dark placeholder:text-on-dark-faint"
      />
      {problem ? (
        <p role="alert" className="text-body text-on-dark">
          {problem}
        </p>
      ) : null}
    </Section>
  )
}

function NoteField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId()
  return (
    <Section label="Note">
      <label htmlFor={id} className="text-body text-on-dark-dim">
        Optional. Route, footing, anything the numbers miss.
      </label>
      <textarea id={id} rows={3} value={value} onChange={(e) => onChange(e.target.value)} className="tap w-full rounded-sm bg-ink p-3 text-body text-on-dark" />
    </Section>
  )
}

/**
 * This program week's runs, each with an Edit and a Remove. Remove asks once, inline; Edit asks too
 * when it would drop a half-filled new run (`asks`). One ask shows at a time.
 */
function WeekRuns({ runs, asks, onEdit, onRemoved }: { runs: Run[]; asks: boolean; onEdit: (run: Run) => void; onRemoved: (id: string) => void }) {
  const [confirming, setConfirming] = useState<{ id: string; what: 'remove' | 'edit' } | null>(null)
  const [removing, setRemoving] = useState(false)
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null)

  async function remove(id: string) {
    setRemoving(true)
    setProblem(null)
    try {
      await deleteRun(id)
    } catch (e) {
      setProblem({ id, text: `The run was not removed (${errorWords(e)}). Tap Yes, remove to try again.` })
      setRemoving(false)
      return
    }
    setRemoving(false)
    setConfirming(null)
    onRemoved(id)
  }

  const ask = (id: string, what: 'remove' | 'edit') => {
    setProblem(null)
    setConfirming({ id, what })
  }

  return (
    <section aria-label="This week’s runs" className="flex flex-col gap-3 border-t border-on-dark-faint pt-4">
      <h2 className={HEADING}>This week’s runs</h2>
      {runs.length === 0 ? (
        <p className="text-body text-on-dark-dim">Nothing logged this week yet.</p>
      ) : (
        <ul className="flex flex-col">
          {runs.map((run) => {
            const row = runRow(run)
            const asking = confirming?.id === run.id ? confirming.what : null
            return (
              <li key={run.id} className="flex flex-col gap-2 border-t border-on-dark-faint py-3 first:border-t-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="flex flex-col">
                    <span className="text-body text-on-dark">
                      {row.when} · {row.what}
                    </span>
                    <span className="text-small text-on-dark-dim">
                      {row.miles} · {row.pain}
                    </span>
                    <span className="text-small text-on-dark-dim">{runRowMore(run)}</span>
                  </div>
                  {asking ? null : (
                    <div className="flex items-center">
                      <Button variant="quiet" disabled={removing} aria-label={`Edit ${row.what}, ${row.when}`} onClick={() => (asks ? ask(run.id, 'edit') : onEdit(run))}>
                        Edit
                      </Button>
                      <Button variant="quiet" disabled={removing} aria-label={`Remove ${row.what}, ${row.when}`} onClick={() => ask(run.id, 'remove')}>
                        Remove
                      </Button>
                    </div>
                  )}
                </div>
                {asking === 'remove' ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-body text-on-dark">Remove this run?</span>
                    <Button disabled={removing} onClick={() => void remove(run.id)}>
                      {removing ? 'Removing…' : 'Yes, remove'}
                    </Button>
                    <Button variant="quiet" disabled={removing} onClick={() => setConfirming(null)}>
                      Keep it
                    </Button>
                  </div>
                ) : null}
                {asking === 'edit' ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-body text-on-dark">This drops the run you were filling in.</span>
                    <Button
                      onClick={() => {
                        setConfirming(null)
                        onEdit(run)
                      }}
                    >
                      Edit this run
                    </Button>
                    <Button variant="quiet" onClick={() => setConfirming(null)}>
                      Keep filling in
                    </Button>
                  </div>
                ) : null}
                {problem?.id === run.id ? (
                  <p role="alert" className="text-body text-on-dark">
                    {problem.text}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
