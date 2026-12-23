import { Fragment, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { SessionProvider, useLanguage } from '@/hooks/session'
import { SyncProvider } from '@/hooks/syncContext'
import { useShownTheme } from '@/hooks/useShownTheme'
import { NowProvider } from '@/hooks/useNow'
import { ToastProvider } from '@/components/ui/Toast'
import { ConfirmProvider } from '@/components/ui/ConfirmProvider'
import { AssistantProvider } from '@/hooks/assistantContext'
import { AssistantDailyCheck } from '@/features/assistant/AssistantDailyCheck'
import { StudyTimerWatcher } from '@/features/study/StudyTimerWatcher'
import { AppDialogs } from './AppDialogs'
import { SaveErrorWatcher } from './SaveErrorWatcher'
import { showDirection } from './showDirection'
import type { Session } from '@/store/session'
import type { AssistantController } from '@/store/assistantController'
import type { SyncController } from '@/store/syncController'

/** Keeps the document theme in sync with the active profile's settings and the device. */
function ThemeSync() {
  const theme = useShownTheme()
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return null
}

/**
 * Draws everything again when the language changes. The screen starts over, so
 * that nothing on it can still hold a text of the old language; an open window,
 * such as Settings, stays open.
 */
function InLanguage({ children }: { children: ReactNode }) {
  const language = useLanguage()
  useLayoutEffect(() => showDirection(language), [language])
  return (
    <ToastProvider>
      <ConfirmProvider>
        <ThemeSync />
        <SaveErrorWatcher />
        <StudyTimerWatcher />
        <AppDialogs>
          <Fragment key={language}>{children}</Fragment>
        </AppDialogs>
      </ConfirmProvider>
    </ToastProvider>
  )
}

export function Providers({
  session,
  syncController = null,
  assistant = null,
  children,
}: {
  session: Session
  syncController?: SyncController | null
  assistant?: AssistantController | null
  children: ReactNode
}) {
  return (
    <SessionProvider session={session}>
      <SyncProvider controller={syncController}>
        <AssistantProvider controller={assistant}>
          <NowProvider>
            <AssistantDailyCheck />
            <InLanguage>{children}</InLanguage>
          </NowProvider>
        </AssistantProvider>
      </SyncProvider>
    </SessionProvider>
  )
}
