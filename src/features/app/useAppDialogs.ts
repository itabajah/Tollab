import { createContext, useContext } from 'react'
import type { SettingsTab } from '@/features/settings/SettingsDialog'

/** The windows that more than one screen can open. */
export interface AppDialogsApi {
  openSettings: (tab?: SettingsTab) => void
  openImport: () => void
  /** From a course page, with that course already chosen. */
  openAddHomework: (courseId?: string) => void
  openAddCourse: () => void
  openAddSemester: () => void
  openEditSemester: () => void
}

export const AppDialogsContext = createContext<AppDialogsApi | null>(null)

export function useAppDialogs(): AppDialogsApi {
  const api = useContext(AppDialogsContext)
  if (api === null) throw new Error('useAppDialogs must be used inside AppDialogs')
  return api
}
