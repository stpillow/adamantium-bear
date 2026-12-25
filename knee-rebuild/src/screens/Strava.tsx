import { useEffect, useState } from 'react'
import { navigate, routeHash } from '../app/router.ts'
import { PROGRAM } from '../app/session.ts'
import { ImportFailure, STRAVA_CONNECT_URL, handDraft, stravaActivities, stravaDisconnect, stravaStatus, type StravaStatus } from '../app/strava.ts'
import { useToday } from '../app/today.ts'
import { Button } from '../components/Button.tsx'
import { Screen } from '../components/Screen.tsx'
import { useHistory, useSettings } from '../db/hooks.ts'
import { scheduledSession } from '../rules/calendar.ts'
import { candidates, importedStravaIds, readActivities, stravaActivityUrl, syncAfter, type Candidate } from '../rules/stravaImport.ts'
import { runTypeFor } from '../rules/weekPlan.ts'
import { dateChoices } from './RunLogger.helpers.ts'
import { DISCONNECTED, accountNeededWords, candidateWords, checkOutcomeWords, disconnectWords, importProblemWords, resultLine, stravaPanel } from './Strava.helpers.ts'

const LABEL = 'font-mono text-small uppercase tracking-[0.22em] text-on-dark-muted'

/**
 * The screen's status message (WCAG 2.2 SC 4.1.3): what came back from Strava's consent page, or what
 * ended the connection. Always mounted, from the first render on, so a screen reader hears the words
 * when they arrive; empty, it takes no room (the margin gives back the Screen's gap).
 */
function StatusLine({ line }: { line: string | null }) {
  return (
    <div role="status" className={line ? undefined : '-mb-6'}>
      {line ? <p className="text-body text-on-dark">{line}</p> : null}
    </div>
  )
}

/**
 * Import from Strava (`#/strava`, Nov 6; PROGRAM-QUESTIONS 142): connect once, then Check Strava lists
 * the activities from the days a run can be logged for, newest first, without ones already logged. A
 * run, elliptical or rowing session opens the run logger filled in, where max pain is still Shawn's to
 * rate before Save; a strength activity points at that day's preview. Nothing is saved from here.
 */
export function Strava({ result }: { result?: string | undefined }) {
  const today = useToday()
  const settings = useSettings()
  const history = useHistory()
  const [status, setStatus] = useState<StravaStatus | null>(null)
  const [list, setList] = useState<Candidate[] | null>(null)
  // How many of Strava's rows the last Check couldn't read (src/rules/stravaImport.ts readActivities).
  const [dropped, setDropped] = useState(0)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // What ended the connection, in words: a Disconnect, or a Check that found Strava no longer accepts it.
  const [left, setLeft] = useState<string | null>(null)

  // Again on each `result`: the consent page lands back here, and the status changed on the way.
  useEffect(() => {
    void stravaStatus().then(setStatus)
  }, [result])

  // The result is read once: this history entry becomes plain #/strava, so a reload or a resumed app doesn't replay
  // "Connected to Strava." The sentence stays for this visit (replaceState fires no hashchange, so the prop holds).
  useEffect(() => {
    if (result === undefined) return
    try {
      window.history.replaceState(window.history.state, '', routeHash({ name: 'strava' }))
    } catch {
      // The address keeps the result; resultLine still drops a line the status contradicts.
    }
  }, [result])

  if (settings === undefined || history === undefined || status === null) {
    return (
      <Screen title="Import from Strava" lead="Checking the connection…">
        <StatusLine line={null} />
      </Screen>
    )
  }
  if (settings === null) {
    return (
      <Screen title="Import from Strava" lead="No settings yet.">
        <p className="text-body text-on-dark-dim">Open the app from Today once so it can set itself up, then come back.</p>
      </Screen>
    )
  }

  const dates = dateChoices(today, settings.startDate)
  const check = async () => {
    const after = syncAfter(dates)
    if (after === null) return
    setBusy(true)
    setProblem(null)
    setLeft(null)
    try {
      const answer = await stravaActivities(after)
      if (answer.kind === 'disconnected') {
        // The function has already cleared the cookie: say why and offer Connect again, with no second call.
        setLeft(answer.words)
        setStatus(DISCONNECTED)
        setList(null)
        return
      }
      const read = readActivities(answer.activities)
      if (read === null) throw new ImportFailure('status', null, 'the import answered without a list')
      setDropped(read.dropped)
      setList(
        candidates(read.activities, importedStravaIds(history.runs), {
          dates,
          scheduledRun: (date) => {
            const session = scheduledSession(date, settings.startDate, PROGRAM.weeklyTemplate, history.sessionMoves).session
            return session ? runTypeFor(session) : null
          },
        }),
      )
    } catch (e: unknown) {
      setProblem(importProblemWords(e, navigator.onLine, 'read'))
    } finally {
      setBusy(false)
    }
  }
  const disconnect = async () => {
    setBusy(true)
    setProblem(null)
    try {
      setLeft(disconnectWords(await stravaDisconnect()))
      setStatus(DISCONNECTED)
      setList(null)
    } catch (e: unknown) {
      setProblem(importProblemWords(e, navigator.onLine, 'disconnect'))
    } finally {
      setBusy(false)
    }
  }
  const came = resultLine(result, status, left !== null)
  const panel = stravaPanel(status)
  const outcome = checkOutcomeWords(list === null ? null : list.length, dropped)

  return (
    <Screen title="Import from Strava" lead="Bring in runs, elliptical and rowing sessions you recorded on Strava.">
      <StatusLine line={left ?? came} />
      {status.account ? (
        <div className="flex flex-col gap-3">
          <p className="text-body text-on-dark-dim">{accountNeededWords(status.account)}</p>
          <Button wide onClick={() => navigate({ name: 'settings' })}>
            Open Settings
          </Button>
        </div>
      ) : panel === 'not-set-up' ? (
        <p className="text-body text-on-dark-dim">Strava isn’t set up on this deployment yet. It needs a Strava API app and three settings in Vercel (docs/integrations.md).</p>
      ) : panel === 'connect' ? (
        <div className="flex flex-col gap-3">
          <p className="text-body text-on-dark-dim">Connecting lets this app read your activities when you tap Check Strava, and nothing else. It never posts to Strava, and nothing syncs in the background.</p>
          <a href={STRAVA_CONNECT_URL} className="tap flex w-full items-center justify-center rounded-sm bg-paper px-6 py-3 font-sans text-body font-medium text-on-light">
            Connect with Strava
          </a>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Button variant="primary" wide disabled={busy} onClick={() => void check()}>
            {busy ? 'Reading Strava…' : `Check Strava for the last ${dates.length} days`}
          </Button>
          {/* What the Check found, as a status message mounted before any Check; busy while one is being read. Empty, it takes no room. */}
          <div aria-busy={busy} className={outcome.length > 0 ? 'flex flex-col gap-4' : '-mb-4'}>
            <div role="status" className="flex flex-col gap-4">
              {outcome.map((line) => (
                <p key={line} className="text-body text-on-dark-dim">
                  {line}
                </p>
              ))}
            </div>
            {list !== null && list.length > 0 ? (
              <ol className="flex flex-col">
                {list.map((c) => {
                  const words = candidateWords(c)
                  return (
                    <li key={c.activityId} className="flex flex-col gap-2 border-t border-on-dark-faint py-3">
                      <span className="text-body font-medium text-on-dark wrap-anywhere">{words.title}</span>
                      <span className="text-small text-on-dark-dim wrap-anywhere">{words.detail}</span>
                      <div className="flex flex-wrap items-center gap-3">
                        {c.kind === 'run' ? (
                          <Button
                            onClick={() => {
                              handDraft(c.draft)
                              navigate({ name: 'run' })
                            }}
                          >
                            Log it
                          </Button>
                        ) : null}
                        {c.kind === 'lift' ? <Button onClick={() => navigate({ name: 'preview', date: c.date })}>Open that day</Button> : null}
                        <a href={stravaActivityUrl(c.activityId)} target="_blank" rel="noreferrer" className="tap inline-flex items-center text-small text-on-dark-dim underline underline-offset-4">
                          View on Strava
                        </a>
                      </div>
                    </li>
                  )
                })}
              </ol>
            ) : null}
          </div>
          <Button variant="quiet" disabled={busy} onClick={() => void disconnect()}>
            Disconnect Strava
          </Button>
        </div>
      )}
      {problem ? (
        <p role="alert" className="text-body text-on-dark">
          {problem}
        </p>
      ) : null}
      <p className={LABEL}>Powered by Strava</p>
    </Screen>
  )
}
