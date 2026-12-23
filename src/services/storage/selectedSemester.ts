import { z } from 'zod'
import { STORAGE_KEYS } from './keys'
import type { StorageLike } from './localStore'

/** Semester ids by profile id. */
const selectionSchema = z.record(z.string(), z.string())

function loadAll(storage: StorageLike): Record<string, string> {
  try {
    return selectionSchema.parse(JSON.parse(storage.getItem(STORAGE_KEYS.SELECTED_SEMESTER) ?? ''))
  } catch {
    return {}
  }
}

/** The semester that was open last in a profile, on this device. */
export function loadSelectedSemester(storage: StorageLike, profileId: string): string | null {
  return loadAll(storage)[profileId] ?? null
}

/** Remembers it. Only a convenience, so a full storage is not worth an error. */
export function saveSelectedSemester(
  storage: StorageLike,
  profileId: string,
  semesterId: string | null,
): void {
  const { [profileId]: previous, ...others } = loadAll(storage)
  if ((previous ?? null) === semesterId) return
  const next = semesterId === null ? others : { ...others, [profileId]: semesterId }
  try {
    storage.setItem(STORAGE_KEYS.SELECTED_SEMESTER, JSON.stringify(next))
  } catch {
    // The next change tries again.
  }
}
