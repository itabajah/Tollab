import { useMemo, useState, type ReactNode } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { useSemester } from '@/hooks/useSemester'
import { AddCourseDialog } from '@/features/courses/AddCourseDialog'
import { AddHomeworkDialog } from '@/features/homework/AddHomeworkDialog'
import { AddSemesterDialog } from '@/features/semesters/AddSemesterDialog'
import { SemesterDialog } from '@/features/semesters/SemesterDialog'
import { FetchDataTab } from '@/features/settings/FetchDataTab'
import { SettingsDialog, type SettingsTab } from '@/features/settings/SettingsDialog'
import { AppDialogsContext, type AppDialogsApi } from './useAppDialogs'

type OpenDialog =
  | { kind: 'settings'; tab: SettingsTab }
  | { kind: 'import' }
  | { kind: 'addHomework'; courseId: string | undefined }
  | { kind: 'addCourse' }
  | { kind: 'addSemester' }
  | { kind: 'editSemester' }

export function AppDialogs({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const semester = useSemester()

  const api = useMemo<AppDialogsApi>(
    () => ({
      openSettings: (tab = 'profile') => setDialog({ kind: 'settings', tab }),
      openImport: () => setDialog({ kind: 'import' }),
      openAddHomework: (courseId) => setDialog({ kind: 'addHomework', courseId }),
      openAddCourse: () => setDialog({ kind: 'addCourse' }),
      openAddSemester: () => setDialog({ kind: 'addSemester' }),
      openEditSemester: () => setDialog({ kind: 'editSemester' }),
    }),
    [],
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
      <Dialog
        open={dialog?.kind === 'import'}
        onOpenChange={onOpenChange}
        title="Import your schedule"
        wide
      >
        <FetchDataTab onImported={() => setDialog(null)} />
      </Dialog>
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
          semester={semester}
          open={dialog?.kind === 'editSemester'}
          onOpenChange={onOpenChange}
        />
      ) : null}
    </AppDialogsContext.Provider>
  )
}
