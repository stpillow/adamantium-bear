import { describe, expect, it, vi } from 'vitest'
import { keepAwake, type Sentinel, type WakeLockDeps } from './wakeLock.ts'

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function fake(visible = true) {
  const sentinels: { release: ReturnType<typeof vi.fn<() => Promise<void>>> }[] = []
  let listener: (() => void) | null = null
  const state = { visible }
  const request = vi.fn(async (): Promise<Sentinel> => {
    const sentinel = { release: vi.fn(async () => {}) }
    sentinels.push(sentinel)
    return sentinel
  })
  const deps: WakeLockDeps = {
    request,
    visible: () => state.visible,
    onVisibility: (fn) => {
      listener = fn
      return () => {
        listener = null
      }
    },
  }
  const show = (on: boolean) => {
    state.visible = on
    listener?.()
  }
  return { deps, request, sentinels, show, listening: () => listener !== null }
}

describe('keepAwake', () => {
  it('asks once when visible, and not while hidden', async () => {
    const shown = fake()
    keepAwake(shown.deps)
    const hidden = fake(false)
    keepAwake(hidden.deps)
    await tick()
    expect(shown.request).toHaveBeenCalledTimes(1)
    expect(hidden.request).not.toHaveBeenCalled()
  })

  it('asks again each time the page comes back', async () => {
    const f = fake()
    keepAwake(f.deps)
    await tick()
    f.show(false)
    f.show(true)
    await tick()
    expect(f.request).toHaveBeenCalledTimes(2)
  })

  it('releases on stop, once, and stops listening', async () => {
    const f = fake()
    const stop = keepAwake(f.deps)
    await tick()
    stop()
    stop()
    expect(f.sentinels[0]?.release).toHaveBeenCalledTimes(1)
    expect(f.listening()).toBe(false)
    f.show(true)
    expect(f.request).toHaveBeenCalledTimes(1)
  })

  it('releases a lock that arrives after stop', async () => {
    const f = fake()
    keepAwake(f.deps)()
    await tick()
    expect(f.sentinels[0]?.release).toHaveBeenCalledTimes(1)
  })

  it('swallows a refused request and tries again when the page comes back', async () => {
    const f = fake()
    f.request.mockRejectedValueOnce(new Error('low battery'))
    keepAwake(f.deps)
    await tick()
    f.show(false)
    f.show(true)
    await tick()
    expect(f.request).toHaveBeenCalledTimes(2)
  })

  it('swallows a release that fails', async () => {
    const f = fake()
    const stop = keepAwake(f.deps)
    await tick()
    f.sentinels[0]?.release.mockRejectedValueOnce(new Error('gone'))
    stop()
    await tick()
  })

  it('does nothing without the browser support', () => {
    const f = fake()
    keepAwake({ ...f.deps, request: null })()
    expect(f.listening()).toBe(false)
  })
})
