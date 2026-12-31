/*
 * Keeps the screen on where the browser allows it. Every refusal (low battery, an older iOS) is
 * swallowed: the screen then locks as it always did.
 */

export interface Sentinel {
  release(): Promise<void>
}

export interface WakeLockDeps {
  request: (() => Promise<Sentinel>) | null
  visible: () => boolean
  onVisibility: (fn: () => void) => () => void
}

/** Holds a lock while the page is visible; the returned function lets it go, and is safe to call twice. */
export function keepAwake(deps: WakeLockDeps): () => void {
  const { request } = deps
  if (!request) return () => {}
  let sentinel: Sentinel | null = null
  let pending = false
  let stopped = false
  const release = (s: Sentinel) => void s.release().catch(() => {})
  const ask = () => {
    if (pending) return
    pending = true
    request().then(
      (s) => {
        pending = false
        if (stopped) release(s)
        else sentinel = s
      },
      () => {
        pending = false
      },
    )
  }
  const unlisten = deps.onVisibility(() => {
    if (stopped || !deps.visible()) return
    // The browser dropped the old lock when the page hid.
    sentinel = null
    ask()
  })
  if (deps.visible()) ask()
  return () => {
    if (stopped) return
    stopped = true
    unlisten()
    if (sentinel) release(sentinel)
    sentinel = null
  }
}

export function browserWakeLock(): WakeLockDeps {
  return {
    request: 'wakeLock' in navigator ? () => navigator.wakeLock.request('screen') : null,
    visible: () => document.visibilityState === 'visible',
    onVisibility: (fn) => {
      document.addEventListener('visibilitychange', fn)
      return () => document.removeEventListener('visibilitychange', fn)
    },
  }
}
