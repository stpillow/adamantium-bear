import { useEffect, useId, useRef, useState } from 'react'
import { accountStatus, keptAccount, redeem as redeemAndConfirm, signOut, type AccountState } from '../../app/account.ts'
import { useEngineMode } from '../../app/mode.ts'
import { Button } from '../../components/Button.tsx'
import { Note, Section } from '../../components/FormParts.tsx'
import { SIGNED_OUT_LEAD, SIGNED_OUT_NOTE, SIGN_OUT_NOTE, accountView, codeProblem, openingAccount, redeemWords, signOutWords } from '../Account.helpers.ts'
import { modeLine } from '../Today.helpers.ts'

/**
 * Settings, Account (M-U2; PROGRAM-QUESTIONS 220): an invite code typed here signs this phone's app
 * in. Hidden on a deployment without accounts. The code is the one free-text field outside notes: a
 * one-time entry, not logging. What shows is accountView's call; the role decides nothing here, and
 * the engine mode it sets (src/rules/engineMode.ts, M-U3) is said under it in words. It opens on the
 * answer this phone last kept, said as being checked, and never waits on the network to appear; the
 * check Settings starts replaces it, or says in words that it got no answer.
 */
export function AccountSection() {
  const id = useId()
  const [state, setState] = useState<AccountState | null>(() => openingAccount(keptAccount(), navigator.onLine))
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  // A refused redeem hands focus back to the field once it takes input again (it is disabled while the code is sent).
  const refocus = useRef(false)
  // The engine mode the kept answer gives this phone (M-U3): said under the account, in words.
  const engine = useEngineMode()
  const line = modeLine(engine)

  useEffect(() => {
    let live = true
    void accountStatus().then((s) => {
      if (live) setState(s)
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (busy || !refocus.current) return
    refocus.current = false
    field.current?.focus()
  }, [busy])

  if (state === null) return null
  const view = accountView(state)
  if (view.kind === 'hidden') return null

  const redeem = async () => {
    const shape = codeProblem(code)
    setSaid(null)
    setProblem(shape)
    if (shape) {
      // Said on the field, with the field in hand to correct it.
      field.current?.focus()
      return
    }
    setBusy(true)
    try {
      const result = await redeemAndConfirm(code)
      if (result.ok) {
        setState({ answer: result.answer, from: 'server', online: true })
        setCode('')
      } else {
        setProblem(redeemWords(result))
        refocus.current = true
      }
    } finally {
      setBusy(false)
    }
  }
  const leave = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const result = await signOut()
      if (result.ok) {
        setState({ answer: { configured: true, signedIn: false }, from: 'server', online: true })
        setSaid(signOutWords(result))
      } else {
        setProblem(signOutWords(result))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    // Signed out, a problem is the code's: it is said on the field (below), not a second time under the section.
    <Section label="Account" saved={false} problem={view.kind === 'signed-out' ? null : problem}>
      {said ? <p className="text-body text-on-dark">{said}</p> : null}
      {(view.kind === 'signed-in' || view.kind === 'signed-out') && view.check ? (
        <p role="status" className="text-body text-on-dark-dim">
          {view.check}
        </p>
      ) : null}
      {view.kind === 'note' ? <p className="text-body text-on-dark-dim">{view.line}</p> : null}
      {line && (view.kind === 'signed-in' || view.kind === 'signed-out') ? <p className="text-body text-on-dark">{line}</p> : null}
      {view.kind === 'signed-in' ? (
        <>
          <p className="text-body text-on-dark wrap-anywhere">{view.line}</p>
          <Note>{view.note}</Note>
          <Button wide disabled={busy || !view.canSignOut} onClick={() => void leave()}>
            {busy ? 'Signing out…' : 'Sign out'}
          </Button>
          <Note>{SIGN_OUT_NOTE}</Note>
        </>
      ) : null}
      {view.kind === 'signed-out' ? (
        <>
          {/* A form, so the keyboard's own key redeems as the button does; the visible label names the field. */}
          <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void redeem()
            }}
          >
            <label htmlFor={id} className="text-body text-on-dark-dim">
              {SIGNED_OUT_LEAD}
            </label>
            <input
              ref={field}
              id={id}
              type="text"
              enterKeyHint="go"
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? `${id}-problem` : undefined}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={32}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              value={code}
              disabled={busy || !view.canRedeem}
              onChange={(e) => setCode(e.target.value)}
              className="tap w-full rounded-sm bg-ink px-3 text-body uppercase text-on-dark disabled:opacity-50"
            />
            {problem ? (
              <p id={`${id}-problem`} role="alert" className="text-body text-on-dark wrap-anywhere">
                {problem}
              </p>
            ) : null}
            <Button type="submit" wide variant="primary" disabled={busy || !view.canRedeem}>
              {busy ? 'Redeeming…' : 'Redeem'}
            </Button>
          </form>
          {view.note ? <Note>{view.note}</Note> : null}
          <Note>{SIGNED_OUT_NOTE}</Note>
        </>
      ) : null}
    </Section>
  )
}
