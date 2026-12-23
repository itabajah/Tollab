import { useEffect } from 'react'
import { useToast } from '@/components/ui/Toast'
import { SAVE_ERROR_EVENT, takeSaveError, type SaveErrorKind } from './saveError'

const MESSAGES: Record<SaveErrorKind, { title: string; description: string }> = {
  save: {
    title: 'Couldn’t save your changes',
    description: 'Your device storage may be full. Tollab will keep trying in the background.',
  },
  damaged: {
    title: 'Some saved data couldn’t be read',
    description: 'A copy was kept. You can download it in Settings, under Profile.',
  },
  newer: {
    title: 'Reload Tollab to keep saving',
    description:
      'This data was saved by a newer version of Tollab. Changes you make here won’t be saved until you reload.',
  },
}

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
      toast.error(MESSAGES[kind].title, { description: MESSAGES[kind].description })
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
