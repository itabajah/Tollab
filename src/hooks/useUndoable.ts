import { useCallback } from 'react'
import { useSession } from '@/hooks/session'
import { useToast } from '@/components/ui/Toast'
import { t } from '@/lib/i18n'

/**
 * Runs an edit and offers to undo it, in place of asking first. Undo reverts
 * only this edit; changes made since then stay.
 */
export function useUndoable(): (message: string, edit: () => void) => void {
  const session = useSession()
  const toast = useToast()
  return useCallback(
    (message, edit) => {
      const undo = session.undoable(edit)
      toast.success(message, { action: { label: t.common.undo, onClick: () => void undo() } })
    },
    [session, toast],
  )
}
