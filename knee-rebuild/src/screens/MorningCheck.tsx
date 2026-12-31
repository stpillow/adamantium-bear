import { useEffect, useRef, useState, type ReactNode } from 'react'
import { checkLink } from '../rules/morningLink.ts'
import { useEngineMode } from '../app/mode.ts'
import { navigate } from '../app/router.ts'
import { PROGRAM, type Gym } from '../app/session.ts'
import { useToday } from '../app/today.ts'
import { Answer } from '../components/Answer.tsx'
import { Button } from '../components/Button.tsx'
import { ReadingWord, readingSentence } from '../components/ReadingWord.tsx'
import { SaveBar } from '../components/SaveBar.tsx'
import { Screen } from '../components/Screen.tsx'
import { Stepper } from '../components/Stepper.tsx'
import { Tap } from '../components/Tap.tsx'
import { useActiveLocation, useHistory, useSettings } from '../db/hooks.ts'
import { addLateMorningCheck, addMorningCheck, foldSettings, saveSettings, type History } from '../db/repo.ts'
import { addDays } from '../rules/calendar.ts'
import type { EngineMode } from '../rules/engineMode.ts'
import { lateCheckFor, type LateCheckOffer } from '../rules/lateCheck.ts'
import { MORNING_TAGS, type IsoDate, type Location, type MorningCheck as CheckRecord, type Settings } from '../schema/index.ts'
import {
  TAG_LABELS,
  afterSave,
  afterWrongTap,
  answeredForm,
  buildCheck,
  buildLateCheck,
  type CheckForm,
  type CheckSubject,
  dateWords,
  dayMovedWords,
  draftWords,
  emptyForm,
  errorWords,
  checkResultView,
  existingCheckLine,
  formFromCheck,
  formIntros,
  formWords,
  kneeQuestions,
  lateChanges,
  lateCheckOffer,
  lateFormLine,
  lateRefusalWords,
  lateResultView,
  lateSubjectWords,
  nextTimeView,
  PAIN_CHANGE_MAX,
  PAIN_CHANGE_MIN,
  sameForm,
  saveWords,
  subjectFor,
  tagIntro,
  subjectWords,
  tagSectionLabel,
  toggleFlag,
  withCheck,
  wrongTapView,
} from './MorningCheck.helpers.ts'
import { clearCheckDraft, dropOldCheckDrafts, readCheckDraft, writeCheckDraft } from './MorningCheck.drafts.ts'

const TITLE = 'Morning check'

/** What a save produced: the record, the settings after it, and the history with it in, for the engine. */
interface Saved {
  check: CheckRecord
  subject: CheckSubject | null
  settings: Settings
  history: History
}

/** What a past morning's save produced (Batch D): the record, its subject, and what it changed in words. */
interface LateSaved {
  check: CheckRecord
  sessionDay: IsoDate
  changes: string[]
}

/**
 * The morning after a session: four knee questions that start unanswered and must all be answered
 * before anything saves, a pain change, the red-flag checklist, six optional tags and a note. Saving shows the knee's reading in words and, for yesterday's lift, what changes next
 * time. With `date` before today (Batch D), the same form for that past morning: offered only while
 * lateCheckFor allows it, saved only when that morning has no check, its red flags a note, never the
 * stop. Every decision here comes from src/rules; this screen renders and collects input.
 */
export function MorningCheck({ date }: { date?: string } = {}) {
  const today = useToday()
  const settings = useSettings()
  const history = useHistory()
  // The next session is planned at the gym Today plans for (M4b).
  const activeLocation = useActiveLocation()
  const { mode } = useEngineMode()
  const [saved, setSaved] = useState<Saved | null>(null)
  const [lateSaved, setLateSaved] = useState<LateSaved | null>(null)
  const [view, setView] = useState<'form' | 'result'>('form')
  // The day the screen opened on, to say so when it changes underneath.
  const [openedOn] = useState<IsoDate>(today)

  if (settings === undefined || history === undefined || activeLocation === undefined || (settings !== null && activeLocation === null)) {
    return (
      <Screen title={TITLE} lead="Opening storage…">
        <p className="text-body text-on-dark-dim">Yesterday's session and the red-flag state load from the phone.</p>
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

  // The result stays first: the live history refreshes after a save, and a past morning's offer
  // then reads "already saved"; the screen must not remount to that refusal.
  if (view === 'result' && lateSaved) return <LateResult mode={mode} saved={lateSaved} />
  // A result from an earlier day never stands in for today's check.
  const current = saved !== null && saved.check.date === today ? saved : null
  if (view === 'result' && current) {
    return (
      <Result
        mode={mode}
        saved={current}
        location={activeLocation}
        today={today}
        onReleased={(next) => setSaved((s) => (s ? { ...s, settings: next } : s))}
        onChange={() => {
          setView('form')
          window.scrollTo(0, 0)
        }}
      />
    )
  }

  if (date !== undefined && date !== today) {
    return (
      <LateCheckScreen
        mode={mode}
        morning={date}
        today={today}
        settings={settings}
        history={history}
        onSaved={(result) => {
          setLateSaved(result)
          setView('result')
        }}
      />
    )
  }

  const yesterday = addDays(today, -1)
  const subject = subjectFor(history.workouts, history.runs, yesterday)
  const existing = current?.check ?? history.morningChecks.find((c) => c.date === today) ?? null

  let notice: DayNotice | undefined
  if (today !== openedOn && existing === null) {
    const draft = readCheckDraft(window.localStorage, openedOn)
    const checked = history.morningChecks.some((c) => c.date === openedOn)
    // The offer takes the session's day, the day before the morning it describes.
    const offer = lateCheckOffer({ date: addDays(openedOn, -1), today, startDate: settings.startDate, history })
    const words = dayMovedWords(mode, { openedOn, today, saved: checked, draft, offered: offer !== null })
    if (words !== null) notice = { words, offer: draft !== null ? offer : null }
  }

  // Keyed on the date alone: the live history refreshes the moment the form's own first write lands,
  // and a remount then would wipe the form and the sentence about a second write (the red-flag state)
  // that failed. Only a new day remounts it, and then a fresh form is what is wanted. The form reads
  // `initial` once, on mount, so it keeps its state across that refresh.
  return (
    <CheckFormScreen
      key={today}
      notice={notice}
      mode={mode}
      initial={existing}
      today={today}
      yesterday={yesterday}
      subject={subject}
      settings={settings}
      history={history}
      onSaved={(result) => {
        setSaved(result)
        setView('result')
      }}
    />
  )
}

/** What the form says after the day changed under it, with the way to the old morning's late check. */
interface DayNotice {
  words: string
  offer: { morning: IsoDate; label: string } | null
}

/** A short mono label over a group, the way the components label their own states. */
function Label({ children }: { children: ReactNode }) {
  return <h2 className="font-mono text-small font-normal uppercase tracking-[0.22em] text-on-dark-muted">{children}</h2>
}

/** `ruled` draws a line above, so the groups under it read as separate ones. */
function Section({ label, ruled = false, children }: { label: string; ruled?: boolean; children: ReactNode }) {
  return (
    <section aria-label={label} className={`flex flex-col gap-3 ${ruled ? 'border-t border-on-dark-faint pt-4' : ''}`}>
      <Label>{label}</Label>
      {children}
    </section>
  )
}

function CheckFormScreen({
  mode,
  initial,
  today,
  yesterday,
  subject,
  settings,
  history,
  notice,
  onSaved,
}: {
  notice?: DayNotice
  mode: EngineMode
  initial: CheckRecord | null
  today: IsoDate
  yesterday: IsoDate
  subject: CheckSubject | null
  settings: Settings
  history: History
  onSaved: (saved: Saved) => void
}) {
  const [opening] = useState<CheckForm>(() => (initial ? formFromCheck(initial) : emptyForm()))
  const [form, setForm, discard] = useDraftedForm(today, today, opening)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const existing = initial ? existingCheckLine(mode, initial) : null

  const words = saveWords({ mode, late: false, form, catalog: PROGRAM.redFlags })

  async function save() {
    const answers = answeredForm(form)
    if (answers === null) return
    const check = buildCheck({ today, link: checkLink(history.workouts, history.runs, yesterday), form: answers, catalog: PROGRAM.redFlags })
    // Tester mode writes nothing to the settings: no red-flag state, nothing suspended (PROGRAM-QUESTIONS 228).
    const next = afterSave(mode, settings, check)
    setSaving(true)
    setError(null)
    try {
      await addMorningCheck(check)
    } catch (e) {
      setError(`The check did not save (${errorWords(e)}). Nothing was written; tap Save again.`)
      setSaving(false)
      return
    }
    if (next !== settings) {
      try {
        await saveSettings(next)
      } catch (e) {
        setError(`The check saved, but the red-flag state did not (${errorWords(e)}). Tap Save again to retry.`)
        setSaving(false)
        return
      }
    }
    setSaving(false)
    clearCheckDraft(window.localStorage, today)
    onSaved({ check, subject, settings: next, history: withCheck(history, check) })
  }

  return (
    <Screen title={TITLE} lead={subjectWords(subject, yesterday, PROGRAM.templates)}>
      {notice ? <DayMoved notice={notice} /> : null}
      {existing?.kind === 'reading' ? (
        <p className="flex flex-wrap items-center gap-2 text-small text-on-dark-dim">
          <span>Already checked in this morning:</span>
          <ReadingWord result={existing.result} />
          <span>Saving again replaces it.</span>
        </p>
      ) : existing?.kind === 'words' ? (
        <p className="text-small text-on-dark-dim">{existing.line}</p>
      ) : null}

      {/* He may have unticked, saved and left: the offer waits here too, while nothing is ticked. */}
      <WrongTap mode={mode} view={form.redFlags.length > 0 ? null : wrongTapView(mode, { settings, checks: history.morningChecks, today })} today={today} onReleased={() => undefined} />

      <Restored discard={discard} alreadySaved={initial !== null} />

      <CheckFields mode={mode} form={form} setForm={setForm} late={false} />

      <SaveBar line={words.line} label={saving ? 'Saving…' : words.label} disabled={saving || !words.ready} error={error} onPress={() => void save()} />
    </Screen>
  )
}

function DayMoved({ notice }: { notice: DayNotice }) {
  const { words, offer } = notice
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="text-body text-on-dark">
        {words}
      </p>
      {offer ? <Button onClick={() => navigate({ name: 'morning', date: offer.morning })}>{offer.label}</Button> : null}
    </div>
  )
}

/**
 * One morning's form, kept as a draft while unsaved (MorningCheck.drafts.ts). The third value is
 * null unless the form opened with a draft back; calling it returns to how the form would have opened.
 */
function useDraftedForm(morning: IsoDate, today: IsoDate, opening: CheckForm) {
  const [form, setForm] = useState<CheckForm>(() => {
    dropOldCheckDrafts(window.localStorage, today)
    return readCheckDraft(window.localStorage, morning) ?? opening
  })
  const [restored, setRestored] = useState(() => !sameForm(form, opening))
  useEffect(() => {
    writeCheckDraft(window.localStorage, morning, form, opening)
  }, [morning, form, opening])
  const discard = restored
    ? () => {
        setForm(opening)
        setRestored(false)
      }
    : null
  return [form, setForm, discard] as const
}

/** Says the unsaved answers are back, with the way to drop them. */
function Restored({ discard, alreadySaved }: { discard: (() => void) | null; alreadySaved: boolean }) {
  if (discard === null) return null
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-body text-on-dark">{draftWords(alreadySaved)}</p>
      <Button variant="quiet" onClick={discard}>
        Discard them
      </Button>
    </div>
  )
}

/**
 * The way back from a wrong red-flag tap, the day it was made: two taps, inline, and a note kept.
 * The rule is asked again on the stored rows as it writes (foldSettings), so a screen gone stale
 * clears nothing.
 */
function WrongTap({ mode, view, today, onReleased }: { mode: EngineMode; view: { line: string; ask: string } | null; today: IsoDate; onReleased: (next: Settings) => void }) {
  const [step, setStep] = useState<'idle' | 'confirm' | 'writing' | 'done'>('idle')
  const [problem, setProblem] = useState<string | null>(null)

  async function release() {
    setStep('writing')
    setProblem(null)
    const kept: { next: Settings | null } = { next: null }
    try {
      const cleared = await foldSettings(today, (stored, checks) => {
        kept.next = afterWrongTap(mode, stored, checks, today, PROGRAM.redFlags)
        return kept.next
      })
      if (!cleared || kept.next === null) {
        setStep('idle')
        setProblem('The stop is still on: something changed since this screen opened. Settings clears it, with a note.')
        return
      }
      setStep('done')
      onReleased(kept.next)
    } catch (e) {
      setStep('confirm')
      setProblem(`The stop is still on: it could not be cleared (${errorWords(e)}). Try again.`)
    }
  }

  // Before the null view: the line stays once the stop, and so the offer, is gone.
  if (step === 'done') {
    return (
      <p role="status" className="text-body text-on-dark">
        The stop is cleared. A note is kept that it was a wrong tap.
      </p>
    )
  }
  if (view === null) return null
  return (
    <Section label="Wrong tap?">
      <p className="text-body text-on-dark">{view.line}</p>
      <p className="text-body text-on-dark-dim">{view.ask}</p>
      {step === 'idle' ? (
        <Button onClick={() => setStep('confirm')}>It was a wrong tap</Button>
      ) : (
        <>
          <p className="text-body text-on-dark">Clear the stop? Progression starts again.</p>
          <Button variant="primary" wide disabled={step === 'writing'} onClick={() => void release()}>
            Yes, clear the stop
          </Button>
          <Button wide disabled={step === 'writing'} onClick={() => setStep('idle')}>
            Keep the stop
          </Button>
        </>
      )}
      {problem ? (
        <p role="alert" className="text-body text-on-dark wrap-anywhere">
          {problem}
        </p>
      ) : null}
    </Section>
  )
}

/** The form's fields, shared by this morning's check and a past morning's: only the words differ. */
function CheckFields({ mode, form, setForm, late }: { mode: EngineMode; form: CheckForm; setForm: (update: (f: CheckForm) => CheckForm) => void; late: boolean }) {
  const noteId = 'morning-check-note'
  const set = <K extends keyof CheckForm>(key: K) => (value: CheckForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const words = formWords(late, mode)
  const intros = formIntros(mode, late, PROGRAM)
  return (
    <>
      <Section label={late ? 'Knee that morning' : 'Knee this morning'}>
        {kneeQuestions(late, mode).map((q) => (
          <Answer key={q.key} label={q.label} value={form[q.key]} options={q.options} onChange={set(q.key)} />
        ))}
      </Section>

      <Section label="Pain">
        <Stepper label={words.painLabel} unit="points" value={form.painChangePoints} onChange={set('painChangePoints')} min={PAIN_CHANGE_MIN} max={PAIN_CHANGE_MAX} />
        <p className="text-small text-on-dark-muted">{words.painNote}</p>
      </Section>

      <Section label={intros.flagSection} ruled>
        <p className="text-small text-on-dark-muted">{intros.flagIntro}</p>
        {intros.lateFlagIntro ? <p className="text-small text-on-dark">{intros.lateFlagIntro}</p> : null}
        {PROGRAM.redFlags.map((flag) => (
          <Tap key={flag.id} label={flag.text} value={form.redFlags.includes(flag.id)} onChange={() => set('redFlags')(toggleFlag(form.redFlags, flag.id))} yes="Flagged" no="No" />
        ))}
        {intros.notFlags ? <p className="text-small text-on-dark-dim">{intros.notFlags}</p> : null}
      </Section>

      <Section label={tagSectionLabel(late)} ruled>
        <p className="text-small text-on-dark-muted">{tagIntro(mode)}</p>
        {MORNING_TAGS.map((tag) => (
          <Tap key={tag} label={TAG_LABELS[tag]} value={form.tags.includes(tag)} onChange={() => set('tags')(toggleFlag(form.tags, tag))} yes="Tagged" no="No" />
        ))}
      </Section>

      <Section label="Note">
        <label htmlFor={noteId} className="text-body text-on-dark-dim">
          Optional. Anything the taps did not catch.
        </label>
        <textarea
          id={noteId}
          rows={3}
          value={form.notes}
          onChange={(e) => set('notes')(e.target.value)}
          className="tap w-full rounded-sm bg-ink p-3 text-body text-on-dark"
        />
      </Section>
    </>
  )
}

/**
 * The result's opening words. The result takes the form's place on a page scrolled down to Save, so
 * it goes to the top and takes focus there, and a screen reader hears "Saved." and the session named.
 * Focus, not role=status: a status that arrives together with its text is not reliably announced.
 */
function ResultLead({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    ref.current?.focus({ preventScroll: true })
  }, [])
  return (
    <span ref={ref} tabIndex={-1}>
      {children}
    </span>
  )
}

/**
 * A past morning's check (Batch D, PROGRAM-QUESTIONS 174): the offer is fixed when the screen opens,
 * so midnight passing under an open form doesn't wipe the answers; Save asks again with the live
 * date and history, and refuses in words, keeping the form, when the morning has left the window or
 * taken a check since.
 */
function LateCheckScreen({ mode, morning, today, settings, history, onSaved }: { mode: EngineMode; morning: IsoDate; today: IsoDate; settings: Settings; history: History; onSaved: (saved: LateSaved) => void }) {
  const sessionDay = addDays(morning, -1)
  const ask = (on: IsoDate, h: History): LateCheckOffer => lateCheckFor({ sessionDay, today: on, startDate: settings.startDate, workouts: h.workouts, runs: h.runs, checks: h.morningChecks })
  const [offer] = useState<LateCheckOffer>(() => ask(today, history))
  const [opening] = useState<CheckForm>(emptyForm)
  const [form, setForm, discard] = useDraftedForm(morning, today, opening)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!offer.ok) {
    return (
      <Screen title={TITLE} lead={lateRefusalWords(offer.refusal, sessionDay)}>
        <div className="flex flex-col gap-3">
          <Button variant="primary" wide onClick={() => navigate({ name: 'week' })}>
            Week
          </Button>
          <Button wide onClick={() => navigate({ name: 'today' })}>
            Today
          </Button>
        </div>
      </Screen>
    )
  }

  const subject = subjectFor(history.workouts, history.runs, sessionDay)

  const words = saveWords({ mode, late: true, form, catalog: PROGRAM.redFlags })

  async function save() {
    const answers = answeredForm(form)
    if (answers === null) return
    const live = ask(today, history)
    if (!live.ok) {
      setError(`${lateRefusalWords(live.refusal, sessionDay)} Nothing was saved.`)
      return
    }
    const check = buildLateCheck({ morning, today, link: checkLink(history.workouts, history.runs, sessionDay), form: answers, catalog: PROGRAM.redFlags })
    setSaving(true)
    setError(null)
    try {
      await addLateMorningCheck(check)
    } catch (e) {
      setError(`The check did not save (${errorWords(e)}). Nothing was written.`)
      setSaving(false)
      return
    }
    setSaving(false)
    clearCheckDraft(window.localStorage, morning)
    onSaved({ check, sessionDay, changes: lateChanges(mode, { check, today, settings, history, program: PROGRAM }) })
  }

  return (
    <Screen title={TITLE} lead={lateSubjectWords(subject, sessionDay, PROGRAM.templates)}>
      <p className="text-body text-on-dark-dim">{lateFormLine(mode)}</p>
      <Restored discard={discard} alreadySaved={false} />
      <CheckFields mode={mode} form={form} setForm={setForm} late />
      <SaveBar line={words.line} label={saving ? 'Saving…' : words.label} disabled={saving || !words.ready} error={error} onPress={() => void save()} />
    </Screen>
  )
}

/**
 * A past morning's result: led by that morning in words, so the reading's "yesterday" reads as the
 * day before it; the reading and its reasons; a red flag as a note with the way to this morning's
 * check; what the check changed; and no way to change it (PROGRAM-QUESTIONS 174).
 */
function LateResult({ mode, saved }: { mode: EngineMode; saved: LateSaved }) {
  const { check, sessionDay, changes } = saved
  const view = lateResultView(mode, check, PROGRAM)
  return (
    <Screen
      title={TITLE}
      lead={
        <ResultLead>
          <span className="text-green-bright">Saved.</span> The check for {dateWords(check.date)}’s morning, after {dateWords(sessionDay)}, logged late.
        </ResultLead>
      }
    >
      {view.kind === 'full' ? (
        <>
          <Section label="Reading">
            <div className="flex flex-col gap-2">
              <ReadingWord result={view.reading.result} />
              <p className="text-lead text-on-dark">{readingSentence(view.reading.result)}</p>
            </div>
            <ul className="flex flex-col gap-1 text-body text-on-dark-dim">
              {view.reading.reasons.map((reason) => (
                <li key={reason}>Because: {reason}.</li>
              ))}
            </ul>
          </Section>

          {view.note ? (
            <Section label="Red flag (past morning)">
              <p className="text-body text-on-dark">{view.note}</p>
              <Button onClick={() => navigate({ name: 'morning' })}>This morning’s check</Button>
            </Section>
          ) : null}

          <Section label="What changed">
            <ul className="flex flex-col gap-1 text-body text-on-dark-dim">
              {changes.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Section>
        </>
      ) : (
        <WrittenResult logged={view.logged} ownFlag={view.ownFlag} />
      )}

      <p className="text-small text-on-dark-muted">A check for a past morning stays as saved.</p>
      <div className="flex flex-col gap-3">
        <Button variant="primary" wide onClick={() => navigate({ name: 'week' })}>
          Week
        </Button>
        <Button wide onClick={() => navigate({ name: 'today' })}>
          Today
        </Button>
      </div>
    </Screen>
  )
}

/** Tester mode (M-U3): what was logged, in words, and a ticked flag as the tester's own note; nothing read. */
function WrittenResult({ logged, ownFlag }: { logged: string[]; ownFlag: string | null }) {
  return (
    <>
      <Section label="What you logged">
        <ul className="flex flex-col gap-1 text-body text-on-dark-dim">
          {logged.map((line) => (
            <li key={line} className="wrap-anywhere">
              {line}
            </li>
          ))}
        </ul>
      </Section>
      {ownFlag ? (
        <Section label="Your note">
          <p className="text-body text-on-dark">{ownFlag}</p>
        </Section>
      ) : null}
    </>
  )
}

function Result({
  mode,
  saved,
  location,
  today,
  onReleased,
  onChange,
}: {
  mode: EngineMode
  saved: Saved
  location: Location
  today: IsoDate
  onReleased: (next: Settings) => void
  onChange: () => void
}) {
  const { check, subject, settings, history } = saved
  const view = checkResultView(mode, saved, PROGRAM)
  return (
    <Screen
      title={TITLE}
      lead={
        <ResultLead>
          <span className="text-green-bright">Saved.</span> {subjectWords(subject, addDays(check.date, -1), PROGRAM.templates)}
        </ResultLead>
      }
    >
      {view.kind === 'full' ? (
        <>
          <Section label="Reading">
            <div className="flex flex-col gap-2">
              <ReadingWord result={view.reading.result} />
              <p className="text-lead text-on-dark">{readingSentence(view.reading.result)}</p>
            </div>
            <ul className="flex flex-col gap-1 text-body text-on-dark-dim">
              {view.reading.reasons.map((reason) => (
                <li key={reason}>Because: {reason}.</li>
              ))}
            </ul>
          </Section>

          {view.stop ? (
            <Section label="Red flag">
              <p className="text-lead font-medium text-on-dark">{view.stop.headline}</p>
              <ul className="flex flex-col gap-1 text-body text-on-dark-dim">
                {view.stop.items.map((item) => (
                  <li key={item}>Flagged: {item}.</li>
                ))}
              </ul>
              <p className="text-body text-on-dark-dim">Progression is suspended until the red-flag state is cleared in Settings with a note.</p>
              <Button onClick={() => navigate({ name: 'settings' })}>Open Settings</Button>
            </Section>
          ) : null}

          <WrongTap mode={mode} view={wrongTapView(mode, { settings, checks: history.morningChecks, today })} today={today} onReleased={onReleased} />

          <Section label="Next time">
            <NextTime subject={subject} settings={settings} history={history} gym={{ location, kit: settings.kit }} />
          </Section>
        </>
      ) : (
        <WrittenResult logged={view.logged} ownFlag={view.ownFlag} />
      )}

      <div className="flex flex-col gap-3">
        <Button variant="primary" wide onClick={() => navigate({ name: 'today' })}>
          Today
        </Button>
        <Button variant="quiet" wide onClick={onChange}>
          Change this check
        </Button>
      </div>
    </Screen>
  )
}

/** For yesterday's lift: one sentence per exercise from the engine, planned with the new history (`nextTimeView`, full mode only). */
function NextTime({ subject, settings, history, gym }: { subject: CheckSubject | null; settings: Settings; history: History; gym: Gym }) {
  const view = nextTimeView('full', { subject, settings, history, gym, program: PROGRAM })
  switch (view.kind) {
    case 'written':
      return null
    case 'no-session':
      return <p className="text-body text-on-dark-dim">No session was logged for yesterday, so this check changes nothing on its own.</p>
    case 'run':
      return <p className="text-body text-on-dark-dim">Yesterday was a run. Its reading counts toward this week's mileage cap; the Week screen shows where the week stands.</p>
    case 'no-template':
      return <p className="text-body text-on-dark-dim">Yesterday's session uses a template this program does not have ({view.templateId}), so there is nothing to plan from.</p>
    case 'failed':
      return <p className="text-body text-on-dark-dim">The next session could not be planned ({view.error}).</p>
  }
  const { openWorkoutId, sentences } = view
  return (
    <>
      <p className="text-body text-on-dark">{view.heading}</p>
      {openWorkoutId !== null ? (
        <div className="flex flex-col gap-3">
          <p className="text-body text-on-dark-dim">Yesterday's session was never finished, so its sets do not count yet. Finish or abandon it in the runner; the next plan will read them.</p>
          <Button onClick={() => navigate({ name: 'session', workoutId: openWorkoutId })}>Open yesterday's session</Button>
        </div>
      ) : null}
      {sentences.length === 0 ? (
        <p className="text-body text-on-dark-dim">Nothing is written for that session yet.</p>
      ) : (
        <ul className="flex flex-col">
          {sentences.map((s) => (
            <li key={s.slotId} className="flex flex-col gap-1 border-t border-on-dark-faint py-3">
              <span className="text-body font-medium text-on-dark">
                {s.name}
                {s.optional ? <span className="text-on-dark-muted"> (optional)</span> : null}
              </span>
              {s.lines.map((line) => (
                <span key={line} className="text-body text-on-dark-dim">
                  {line}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
