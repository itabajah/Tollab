import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAppState, useSession } from '@/hooks/session'
import { useSemester } from '@/hooks/useSemester'
import { useToast } from '@/components/ui/Toast'
import { t } from '@/lib/i18n'
import { AddCourseDialog } from '@/features/courses/AddCourseDialog'
import { AddHomeworkDialog } from '@/features/homework/AddHomeworkDialog'
import { AddSemesterDialog } from '@/features/semesters/AddSemesterDialog'
import { SemesterDialog } from '@/features/semesters/SemesterDialog'
import { SettingsDialog, type SettingsTab } from '@/features/settings/SettingsDialog'
import { AppDialogsContext, type AppDialogsApi } from './useAppDialogs'

type OpenDialog =
  | { kind: 'settings'; tab: SettingsTab }
  | { kind: 'addHomework'; courseId: string | undefined }
  | { kind: 'addCourse' }
  | { kind: 'addSemester' }
  /** Bound to one semester: another can be selected while the window is open. */
  | { kind: 'editSemester'; semesterId: string }

export function AppDialogs({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const session = useSession()
  const selected = useSemester()
  const editedId = dialog?.kind === 'editSemester' ? dialog.semesterId : undefined
  const edited = useAppState((s) => s.data.semesters.find((sem) => sem.id === editedId))
  const semester = editedId === undefined ? selected : edited

  const isGone = editedId !== undefined && edited === undefined

  const api = useMemo<AppDialogsApi>(
    () => ({
      openSettings: (tab = 'profile') => setDialog({ kind: 'settings', tab }),
      openAddHomework: (courseId) => setDialog({ kind: 'addHomework', courseId }),
      openAddCourse: () => setDialog({ kind: 'addCourse' }),
      openAddSemester: () => setDialog({ kind: 'addSemester' }),
      openEditSemester: () => {
        const semesterId = session.appStore.getState().currentSemesterId
        if (semesterId) setDialog({ kind: 'editSemester', semesterId })
      },
    }),
    [session],
  )
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(null)
  }

  return (
    <AppDialogsContext.Provider value={api}>
      {children}
      <SettingsDialog
        open={dialog?.kind === 'settings'}
        initialTab={dialog?.kind === 'settings' ? dialog.tab : 'profile'}
        onOpenChange={onOpenChange}
      />
      <AddHomeworkDialog
        open={dialog?.kind === 'addHomework'}
        courseId={dialog?.kind === 'addHomework' ? dialog.courseId : undefined}
        onOpenChange={onOpenChange}
        onAddCourse={api.openAddCourse}
      />
      <AddCourseDialog open={dialog?.kind === 'addCourse'} onOpenChange={onOpenChange} />
      <AddSemesterDialog open={dialog?.kind === 'addSemester'} onOpenChange={onOpenChange} />
      {semester ? (
        <SemesterDialog
          key={semester.id}
          semester={semester}
          open={dialog?.kind === 'editSemester'}
          onOpenChange={onOpenChange}
        />
      ) : null}
      {isGone ? <SemesterGone onClose={() => setDialog(null)} /> : null}
    </AppDialogsContext.Provider>
  )
}

/** Says why the window closed when its semester was deleted in another tab or on another device. */
function SemesterGone({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  useEffect(() => {
    toast.info(t.semesters.gone)
    onClose()
  }, [toast, onClose])
  return null
}
