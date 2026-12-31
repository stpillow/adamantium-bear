import { useEffect, useRef, useState } from 'react'
import { appleHealth } from '../app/health.ts'
import { navigate } from '../app/router.ts'
import { PROGRAM } from '../app/session.ts'
import { handDraft } from '../app/strava.ts'
import { useTimeZone } from '../app/timeZone.ts'
import { useToday } from '../app/today.ts'
import { Button } from '../components/Button.tsx'
import { Screen } from '../components/Screen.tsx'
import { useHistory, useSettings } from '../db/hooks.ts'
import { scheduledSession } from '../rules/calendar.ts'
import { healthOffers, healthSpan, liftStanding, withHeartRate, type HealthOffer, type HealthWorkout } from '../rules/healthImport.ts'
import { runTypeFor } from '../rules/weekPlan.ts'
import type { IsoDate } from '../schema/index.ts'
import { listWords, offerWords, PERMISSION_HINT } from './AppleHealth.helpers.ts'
import { dateChoices } from './RunLogger.helpers.ts'
import { sessionLetter } from './Today.helpers.ts'

const TITLE = 'Import from Apple Health'

/**
 * Import from Apple Health (`#/health`, the iPhone app only; PROGRAM-QUESTIONS 293 to 295): one tap
 * reads the workouts from the days a run can be logged for. A run, elliptical or rowing workout opens
 * the run logger filled in, heart rate included; max pain and effort are still Shawn's to rate before
 * Save. Nothing is saved from here, and nothing is written to Health.
 */
export function AppleHealth() {
  const today = useToday()
  const timeZone = useTimeZone()
  const settings = useSettings()
  const history = useHistory()
  const [workouts, setWorkouts] = useState<HealthWorkout[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // A read can outlast the screen: one that ends after he left hands nothing over and takes him nowhere.
  const showing = useRef(false)
  useEffect(() => {
    showing.current = true
    return () => {
      showing.current = false
    }
  }, [])

  if (settings === undefined || history === undefined) {
    return (
      <Screen title={TITLE} lead="Reading the log…">
        {null}
      </Screen>
    )
  }
  if (settings === null || appleHealth === null) {
    return (
      <Screen title={TITLE} lead={settings === null ? 'This phone isn’t set up yet.' : 'Only the iPhone app can read Apple Health.'}>
        <Button wide onClick={() => navigate({ name: 'today' })}>
          Today
        </Button>
      </Screen>
    )
  }

  const health = appleHealth
  const sessionOn = (date: IsoDate) => scheduledSession(date, settings.startDate, PROGRAM.weeklyTemplate, history.sessionMoves).session
  const dates = dateChoices(today, settings.startDate)
  // Worked out on every render, against the log as it is now.
  const list = workouts === null
    ? null
    : healthOffers(workouts, {
        timeZone,
        dates,
        scheduledRun: (date) => {
          const session = sessionOn(date)
          return session ? runTypeFor(session) : null
        },
        liftOn: (date) => {
          const session = sessionOn(date)
          return liftStanding({
            date,
            today,
            startDate: settings.startDate,
            currentPhase: settings.currentPhase,
            phaseEnteredWeek: settings.phaseEnteredWeek,
            letter: session === null ? null : sessionLetter(session),
            templates: PROGRAM.templates,
          })
        },
        runs: history.runs,
        liftDays: new Set(history.workouts.map((w) => w.date)),
      })

  const check = async () => {
    const span = healthSpan(dates, new Date())
    if (span === null) return
    setBusy(true)
    setProblem(null)
    try {
      setWorkouts(await health.workouts(span))
    } catch (e: unknown) {
      setProblem(`Apple Health could not be read: ${e instanceof Error ? e.message : String(e)}.`)
    } finally {
      setBusy(false)
    }
  }
  const open = async (offer: Extract<HealthOffer, { kind: 'run' }>) => {
    setBusy(true)
    const heart = await health.heartRate({ startDate: offer.from, endDate: offer.to })
    if (!showing.current) return
    handDraft(withHeartRate(offer.draft, heart))
    navigate({ name: 'run' })
  }
  const line = list === null ? null : listWords(list.offers.length, list.leftOut, dates.length)

  return (
    <Screen title={TITLE} lead="Bring in runs, elliptical and rowing workouts from your watch.">
      <p className="text-body text-on-dark-dim">This reads your workouts when you tap, and nothing else. It never writes to Health, nothing syncs in the background, and what it reads stays on this phone.</p>
      <Button variant="primary" wide disabled={busy || dates.length === 0} onClick={() => void check()}>
        {busy ? 'Reading Apple Health…' : dates.length === 0 ? 'Runs log from the first day of the program' : `Check the last ${dates.length} ${dates.length === 1 ? 'day' : 'days'}`}
      </Button>
      {list !== null && list.offers.length > 0 ? (
        <ol className="flex flex-col">
          {list.offers.map((offer) => {
            const words = offerWords(offer)
            return (
              <li key={offer.id} className="flex flex-col gap-2 border-t border-on-dark-faint py-3">
                <span className="text-body font-medium text-on-dark wrap-anywhere">{words.title}</span>
                <span className="text-small text-on-dark-dim wrap-anywhere">{words.detail}</span>
                <div>
                  {offer.kind === 'run' ? (
                    <Button variant={offer.alreadyLogged ? 'quiet' : 'secondary'} disabled={busy} onClick={() => void open(offer)}>
                      {offer.alreadyLogged ? 'Log it anyway' : 'Log it'}
                    </Button>
                  ) : offer.standing === 'loggable' ? (
                    <Button onClick={() => navigate({ name: 'preview', date: offer.date })}>Open that day</Button>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      ) : null}
      {line ? <p className="text-body text-on-dark-dim">{line}</p> : null}
      {list !== null ? <p className="text-small text-on-dark-muted">{PERMISSION_HINT}</p> : null}
      {problem ? (
        <p role="alert" className="text-body text-on-dark">
          {problem}
        </p>
      ) : null}
    </Screen>
  )
}
