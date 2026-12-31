import { useEffect, useState } from 'react'
import { Button } from './Button.tsx'
import { RESCUE_EXPORT_NOTE, rescueExportWords, unreadableRowsWords } from './ErrorBoundary.helpers.ts'
import type { RescueExporter, RescueFile } from './ErrorBoundary.export.ts'

type Ready = RescueFile & { url: string | null }

/** The download link, styled as Settings' is. */
const LINK = 'tap flex w-full items-center justify-center rounded-sm border border-on-dark-faint bg-navy-lift px-6 py-3 text-center font-sans text-body font-medium text-on-dark wrap-anywhere'

/**
 * Export JSON on the screen where the whole app stopped, or storage would not open (hardening
 * rob-2). Settings holds the export, and Settings is behind the same failure, so without this the
 * one copy of the log could not be taken off the phone from inside the app. The file is the one
 * Settings writes: a tap reads every table and says what the file holds and which rows no longer
 * read; a second hands it to the share sheet, or saves it through a link. Nothing is written to
 * storage. The code that reads storage is handed in (`exporter`, from the app's chunk), so this file
 * imports none of it and renders whatever else failed.
 */
export function RescueExport({ exporter }: { exporter: RescueExporter }) {
  const [ready, setReady] = useState<Ready | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const url = ready?.url
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [ready])

  async function prepare(): Promise<void> {
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      const file = await exporter.prepare(new Date())
      setReady({ ...file, url: file.route === 'download' ? URL.createObjectURL(file.file) : null })
    } catch (e) {
      setReady(null)
      setError(rescueExportWords({ kind: 'nothing', reason: e }))
    } finally {
      setBusy(false)
    }
  }

  async function share(file: Ready): Promise<void> {
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      const outcome = await exporter.share(file.file)
      if (outcome.kind === 'shared') {
        setReady(null)
        setNotice(rescueExportWords({ kind: 'shared', name: file.name }))
      } else if (outcome.kind === 'failed') {
        // The sheet itself failed: the same file goes through a download link instead, where there is somewhere to download to.
        if (exporter.downloads) setReady({ ...file, route: 'download', url: URL.createObjectURL(file.file) })
        setError(rescueExportWords({ kind: exporter.downloads ? 'share-failed' : 'share-retry', reason: outcome.reason }))
      } else {
        setNotice(rescueExportWords({ kind: outcome.kind }))
      }
    } catch (e) {
      setError(rescueExportWords({ kind: exporter.downloads ? 'share-failed' : 'share-retry', reason: e }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Export" className="flex flex-col gap-3 border-t border-on-dark-faint pt-4">
      <p className="text-small text-on-dark-muted">{RESCUE_EXPORT_NOTE}</p>
      <Button wide disabled={busy} onClick={() => void prepare()}>
        {busy && !ready ? 'Reading…' : ready ? 'Export JSON again' : 'Export JSON'}
      </Button>
      {ready ? (
        <>
          <p className="text-body text-on-dark-dim wrap-anywhere">
            {ready.name}: {ready.holds}
          </p>
          {ready.unreadable.length > 0 ? (
            <div role="alert" className="flex flex-col gap-1">
              <p className="text-body text-on-dark">{unreadableRowsWords(ready.unreadable.length)}</p>
              <ul className="flex list-disc flex-col gap-1 pl-6">
                {ready.unreadable.map((line) => (
                  <li key={line} className="text-small text-on-dark-dim wrap-anywhere">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {ready.route === 'share' ? (
            <Button variant="primary" wide disabled={busy} onClick={() => void share(ready)}>
              {busy ? 'Sharing…' : 'Share the file'}
            </Button>
          ) : ready.url ? (
            <a
              href={ready.url}
              download={ready.name}
              onClick={() => {
                setError(null)
                setNotice(rescueExportWords({ kind: 'saving', name: ready.name }))
              }}
              className={LINK}
            >
              Save {ready.name}
            </a>
          ) : null}
        </>
      ) : null}
      {notice ? (
        <p role="status" className="text-body text-on-dark">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-body text-on-dark">
          {error}
        </p>
      ) : null}
    </section>
  )
}
