import { readFirstRunDraft, type FirstRunDraft } from './Welcome.helpers.ts'

/*
 * What first run holds before anything is saved (M-U1): the answers as typed, kept in memory while
 * the steps change routes (each step is a hash, so the back gesture steps back) and in local storage
 * so a reload, a new version or an iOS kill loses nothing. Let go once the answers are saved (Start),
 * after Reset all data (a reset phone must ask the side again: it has no default) and after an import
 * from the first screen. Also the one-shot sentences a screen leaves for the next one: Reset's for
 * first run, and a first-screen import's for Today. Storage is passed in, so the tests run without a
 * browser; where it can't be read or written, the answers live in memory only.
 */

const DRAFT_KEY = 'knee-rebuild:first-run'

export interface FirstRunIo {
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
}

const defaultIo: FirstRunIo = {
  storage: () => {
    try {
      return window.localStorage
    } catch {
      return null
    }
  },
}

let draft: FirstRunDraft | null = null

/** The draft in memory, else the kept one read back; null when there is none. Only reads. */
export function firstRunDraft(lists: Parameters<typeof readFirstRunDraft>[2], todayFor: (zone: string) => string, io: FirstRunIo = defaultIo): FirstRunDraft | null {
  if (draft !== null) return draft
  try {
    const raw = io.storage()?.getItem(DRAFT_KEY) ?? null
    return raw === null ? null : readFirstRunDraft(raw, todayFor, lists)
  } catch {
    return null
  }
}

export function keepFirstRunDraft(next: FirstRunDraft, io: FirstRunIo = defaultIo): void {
  draft = next
  try {
    io.storage()?.setItem(DRAFT_KEY, JSON.stringify(next))
  } catch {
    // Full or private storage: the answers stay in memory.
  }
}

export function forgetFirstRunDraft(io: FirstRunIo = defaultIo): void {
  draft = null
  try {
    io.storage()?.removeItem(DRAFT_KEY)
  } catch {
    // Nothing to do: what can't be removed couldn't be written either.
  }
}

type NoticeFor = 'welcome' | 'today'
const notices = new Map<NoticeFor, string>()

/** Leaves a sentence for the next mount of a screen, said once. */
export function leaveNotice(where: NoticeFor, text: string | null): void {
  if (text === null) notices.delete(where)
  else notices.set(where, text)
}

/** The sentence left for this screen, once; null when none was. */
export function takeNotice(where: NoticeFor): string | null {
  const text = notices.get(where) ?? null
  notices.delete(where)
  return text
}
