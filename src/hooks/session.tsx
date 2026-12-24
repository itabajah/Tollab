import { createContext, useContext, type ReactNode } from 'react'
import { useStore } from 'zustand'
import type { Session } from '@/store/session'
import type { AppStoreState } from '@/store/appStore'
import type { StudyTimerState } from '@/store/studyTimerStore'
import type { ProfilesState } from '@/store/profilesStore'
import type { Style } from '@/lib/styles'
import type { Language } from '@/lib/i18n/languages'

/** The action functions of the app store, without the reactive state fields. */
type AppActions = Omit<AppStoreState, 'data' | 'currentSemesterId'>

const SessionContext = createContext<Session | null>(null)

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
}

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (session === null) {
    throw new Error('useSession must be used inside a SessionProvider')
  }
  return session
}

/** Reactive selector over the active profile's app store. */
export function useAppState<T>(selector: (state: AppStoreState) => T): T {
  return useStore(useSession().appStore, selector)
}

/**
 * Stable action bundle (zustand actions never change identity). The return type
 * is narrowed to just the actions — the `data`/`currentSemesterId` fields on the
 * snapshot are NON-reactive here, so reading them off this hook is a type error;
 * use `useAppState` for reactive state.
 */
export function useAppActions(): AppActions {
  const store = useSession().appStore
  return store.getState()
}

/** The language on screen, for what depends on more than its texts in `t`. */
export function useLanguage(): Language {
  return useStore(useSession().language, (state) => state.language)
}

/** The style on screen, for what differs in more than colors, letters and corners. */
export function useStyle(): Style {
  return useStore(useSession().style, (state) => state.style)
}

export function useStudyTimer<T>(selector: (state: StudyTimerState) => T): T {
  return useStore(useSession().studyTimer, selector)
}

export function useProfilesState<T>(selector: (state: ProfilesState) => T): T {
  return useStore(useSession().profilesStore, selector)
}
