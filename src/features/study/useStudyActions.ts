import { useMemo } from 'react'
import type { StudyPlanData, StudySession } from '@/domain/model'
import { finishSession, reopenSession, semesterStudy } from '@/domain/studyPlan'
import { useSession } from '@/hooks/session'
import { useUndoable } from '@/hooks/useUndoable'
import { formatDuration, formatYmd } from '@/lib/dates'
import { studiedMs } from '@/store/studyTimerStore'

const HALF_HOUR_MS = 1_800_000

export const hoursText = (hours: number) => formatDuration(hours * 60)

export function useStudyActions() {
  const session = useSession()
  const undoable = useUndoable()

  return useMemo(() => {
    const { appStore, profilesStore, studyTimer } = session

    /** Edits the plan as it stands today, so what is saved is what was on screen. */
    const edit = (semesterId: string, change: (plan: StudyPlanData) => StudyPlanData) => {
      const { data, updateStudyPlan } = appStore.getState()
      const semester = data.semesters.find((s) => s.id === semesterId)
      if (!semester) return
      const today = formatYmd(new Date())
      const next = change(semesterStudy(semester, today).plan)
      updateStudyPlan(semesterId, semesterStudy({ ...semester, studyPlan: next }, today).plan)
    }
    const finish = (semesterId: string, done: Omit<StudySession, 'done'>, message: string) =>
      undoable(message, () => edit(semesterId, (plan) => finishSession(plan, done)))

    return {
      edit,
      setDone: (semesterId: string, item: StudySession, done: boolean) => {
        if (done) finish(semesterId, item, 'Study session done')
        else edit(semesterId, (plan) => reopenSession(plan, item.id))
      },
      start: (semesterId: string, { id, examId, date, hours }: StudySession) =>
        studyTimer.getState().start({
          profileId: profilesStore.getState().activeProfileId,
          semesterId,
          session: { id, examId, date, hours },
        }),
      pause: () => studyTimer.getState().pause(),
      resume: () => studyTimer.getState().resume(),
      /** The whole session counts as studied. */
      finishTimer: () => {
        const { timer, clear } = studyTimer.getState()
        if (!timer) return
        clear()
        finish(timer.semesterId, timer.session, 'Study session done')
      },
      /** Counts the full half hours studied; the rest is planned again. */
      stopTimer: () => {
        const { timer, clear } = studyTimer.getState()
        if (!timer) return
        const hours = Math.floor(studiedMs(timer, Date.now()) / HALF_HOUR_MS) / 2
        clear()
        if (hours > 0) {
          finish(
            timer.semesterId,
            { ...timer.session, hours },
            `${hoursText(hours)} of study saved`,
          )
        }
      },
    }
  }, [session, undoable])
}
