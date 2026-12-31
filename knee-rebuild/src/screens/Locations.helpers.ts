import type { Available, ChecklistGroup } from '../rules/equipment.ts'
import { archivedLocations, canArchive, listedLocations } from '../rules/locations.ts'
import { checklistNotHere } from '../rules/whereYouTrain.ts'
import type { Location } from '../schema/index.ts'

/*
 * Where you train (`#/locations`, M4b): each gym the lists offer in words. Wording only; what a
 * gym lacks comes from src/rules/whereYouTrain.ts, which gyms are listed and which can be archived
 * from src/rules/locations.ts.
 */

/** A gym's rack in words: "Dumbbells to 80 lb", or "No dumbbells" for a max of 0. */
export function rackWords(dumbbellMaxLb: number): string {
  return dumbbellMaxLb > 0 ? `Dumbbells to ${dumbbellMaxLb} lb` : 'No dumbbells'
}

/** How many of the checklist's items aren't here: "1 not here", "3 not here", or "everything here". */
export function notHereWords(count: number): string {
  return count === 0 ? 'everything here' : `${count} not here`
}

export interface LocationRow {
  id: string
  name: string
  active: boolean
  /** "Dumbbells to 80 lb · 3 not here". */
  summary: string
  /** Archive is offered: every gym but Planet Fitness, which unstamped workouts fall back to. */
  archivable: boolean
}

/** "Dumbbells to 80 lb · 3 not here": a gym's row in words, listed or archived. */
function gymSummary(location: Location, checklist: readonly ChecklistGroup[], availableOf: (location: Location) => Available): string {
  return `${rackWords(location.dumbbellMaxLb)} · ${notHereWords(checklistNotHere(checklist, availableOf(location)).length)}`
}

/**
 * One row per gym the lists offer (archived ones have left them), Planet Fitness first, the active
 * one marked. `availableOf` is what is here at a gym (its list, rack and the bag, less mark-offs);
 * the count is the checklist's items that aren't (`checklistNotHere`), which leaves the rack and the
 * bag to their own words.
 */
export function locationRows(
  locations: readonly Location[],
  activeId: string,
  checklist: readonly ChecklistGroup[],
  availableOf: (location: Location) => Available,
): LocationRow[] {
  return listedLocations(locations).map((l) => ({
    id: l.id,
    name: l.name,
    active: l.id === activeId,
    summary: gymSummary(l, checklist, availableOf),
    archivable: canArchive(l.id),
  }))
}

export interface ArchivedRow {
  id: string
  name: string
  summary: string
}

/** One row per archived gym, for the list under the gyms. */
export function archivedRows(locations: readonly Location[], checklist: readonly ChecklistGroup[], availableOf: (location: Location) => Available): ArchivedRow[] {
  return archivedLocations(locations).map((l) => ({ id: l.id, name: l.name, summary: gymSummary(l, checklist, availableOf) }))
}

/** The button that opens and closes the archived list. */
export function archivedToggleWords(count: number, open: boolean): string {
  if (open) return 'Hide archived gyms'
  return `Show ${count} archived ${count === 1 ? 'gym' : 'gyms'}`
}

/** What bringing a gym back came to; `active` when it was also made the active gym again. */
export function broughtBackWords(name: string, active: boolean): string {
  return active ? `${name} is back on the list and is the active gym again.` : `${name} is back on the list, with its equipment as it was.`
}

/** The first of Archive's two inline taps asks this; there is no delete, since workouts point at the gym. */
export function archiveAsk(name: string): string {
  return `Archive ${name}? It leaves the lists, and its sessions stay with it. You can bring it back from the archived gyms, under the list.`
}

/** What archiving came to: archiving the active gym returns to Planet Fitness, and says so. */
export function archivedWords(name: string, activeMovedHome: boolean, homeName: string): string {
  return activeMovedHome ? `${name} is archived. It was the active gym, so ${homeName} is active again.` : `${name} is archived.`
}

/** A failed write in one sentence, with what the phone still holds. */
export function failedWords(what: string, error: unknown, still: string): string {
  const reason = error instanceof Error ? error.message : String(error)
  return `${what} did not save (${reason}); ${still}`
}
