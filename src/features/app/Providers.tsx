import { Fragment, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { SessionProvider, useLanguage, useStyle } from '@/hooks/session'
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

/** Keeps the document in the chosen style, and in the theme of the profile or the device. */
function ThemeSync() {
  const theme = useShownTheme()
  const style = useStyle()
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useLayoutEffect(() => {
    document.documentElement.dataset.style = style
  }, [style])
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
