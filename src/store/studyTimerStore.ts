import { createStore, type StoreApi } from 'zustand/vanilla'
import type { StorageLike } from '@/services/storage/localStore'
import { loadStudyTimer, saveStudyTimer, type StudyTimer } from '@/services/storage/studyTimer'

export interface StudyTimerState {
  /** One at a time; null when nothing is timed. */
  timer: StudyTimer | null
  start: (target: Pick<StudyTimer, 'profileId' | 'semesterId' | 'session'>) => void
  pause: () => void
  resume: () => void
  clear: () => void
}
export type StudyTimerStore = StoreApi<StudyTimerState>

export const studiedMs = (timer: StudyTimer, now: number) =>
  timer.bankedMs + (timer.since === null ? 0 : Math.max(0, now - timer.since))

export const remainingMs = (timer: StudyTimer, now: number) =>
  Math.max(0, timer.session.hours * 3_600_000 - studiedMs(timer, now))

/** It keeps times, not a count, so it stays right while the page sleeps or is closed. */
export function createStudyTimerStore(storage: StorageLike, now: () => number): StudyTimerStore {
  return createStore<StudyTimerState>((set, get) => {
    const put = (timer: StudyTimer | null) => {
      saveStudyTimer(storage, timer)
      set({ timer })
    }
    return {
      timer: loadStudyTimer(storage),
      start: (target) => put({ ...target, bankedMs: 0, since: now() }),
      pause: () => {
        const { timer } = get()
        if (timer) put({ ...timer, bankedMs: studiedMs(timer, now()), since: null })
      },
      resume: () => {
        const { timer } = get()
        if (timer?.since === null) put({ ...timer, since: now() })
      },
      clear: () => put(null),
    }
  })
}
