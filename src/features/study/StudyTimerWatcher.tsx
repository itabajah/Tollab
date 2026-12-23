import { useEffect } from 'react'
import { useProfilesState, useStudyTimer } from '@/hooks/session'
import { useNow } from '@/hooks/useNow'
import { remainingMs } from '@/store/studyTimerStore'
import { useStudyActions } from './useStudyActions'

/** Marks the timed session done when its time is up, whatever screen is open. */
export function StudyTimerWatcher() {
  const timer = useStudyTimer((s) => s.timer)
  const profileId = useProfilesState((s) => s.activeProfileId)
  const { finishTimer } = useStudyActions()
  // The clock also ticks when a sleeping page wakes up, where timeouts come late.
  const now = useNow()

  useEffect(() => {
    if (!timer || timer.since === null || timer.profileId !== profileId) return
    const id = setTimeout(finishTimer, remainingMs(timer, Date.now()))
    return () => clearTimeout(id)
  }, [timer, profileId, finishTimer, now])
  return null
}
