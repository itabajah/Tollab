import { useEffect } from 'react'
import { useToast } from '@/components/ui/Toast'
import { t } from '@/lib/i18n'
import { SAVE_ERROR_EVENT, takeSaveError, type SaveErrorKind } from './saveError'

/**
 * Surfaces a failed local write (e.g. storage quota exceeded) as a toast.
 * localStorage is the source of truth between sessions, so a silent save failure
 * risks data loss with no warning. The session keeps retrying on the next flush;
 * a single throttled toast tells the user without spamming one per retry.
 */
export function SaveErrorWatcher() {
  const toast = useToast()
  useEffect(() => {
    // One cooldown per kind, so a "storage full" toast can't hide a different problem.
    const timers = new Map<SaveErrorKind, ReturnType<typeof setTimeout>>()
    const handler = () => {
      const kind = takeSaveError()
      if (kind === null || timers.has(kind)) return
      toast.error(t.saveError[kind].title, { description: t.saveError[kind].description })
      timers.set(
        kind,
        setTimeout(() => timers.delete(kind), 30_000),
      )
    }
    handler() // a failure from before mount
    window.addEventListener(SAVE_ERROR_EVENT, handler)
    return () => {
      window.removeEventListener(SAVE_ERROR_EVENT, handler)
      timers.forEach((timer) => clearTimeout(timer))
    }
  }, [toast])
  return null
}
