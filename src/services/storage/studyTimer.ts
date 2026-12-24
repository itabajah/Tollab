import { z } from 'zod'
import { STORAGE_KEYS } from './keys'
import type { StorageLike } from './localStore'

const studyTimerSchema = z.object({
  profileId: z.string(),
  semesterId: z.string(),
  session: z.object({
    id: z.string(),
    examId: z.string(),
    date: z.string(),
    hours: z.number().positive().max(24),
  }),
  /** Studied before the last pause. */
  bankedMs: z.number().min(0),
  /** When it was last started; null while paused. */
  since: z.number().nullable(),
})
export type StudyTimer = z.infer<typeof studyTimerSchema>

export function loadStudyTimer(storage: StorageLike): StudyTimer | null {
  try {
    return studyTimerSchema.parse(JSON.parse(storage.getItem(STORAGE_KEYS.STUDY_TIMER) ?? ''))
  } catch {
    return null
  }
}

/** Kept so that a reload doesn't lose the time; a full storage is not worth an error. */
export function saveStudyTimer(storage: StorageLike, timer: StudyTimer | null): void {
  try {
    if (timer === null) storage.removeItem(STORAGE_KEYS.STUDY_TIMER)
    else storage.setItem(STORAGE_KEYS.STUDY_TIMER, JSON.stringify(timer))
  } catch {
    // It still runs until the page closes.
  }
}
