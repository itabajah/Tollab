import { useCallback } from 'react'
import { useSession } from '@/hooks/session'
import { useToast } from '@/components/ui/Toast'
import { t } from '@/lib/i18n'
import type { Language } from '@/lib/i18n/languages'

/** Switches the language, and says so when its texts can't be loaded. */
export function useChooseLanguage(): (language: Language) => Promise<void> {
  const session = useSession()
  const toast = useToast()
  return useCallback(
    async (language) => {
      const shown = await session.language.getState().choose(language)
      if (!shown) toast.error(t.settings.languageFailed)
    },
    [session, toast],
  )
}
