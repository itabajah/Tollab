import { useEffect, useState } from 'react'
import { useToast } from '@/components/ui/Toast'
import { useSyncController } from '@/hooks/syncContext'
import { t } from '@/lib/i18n'

const errorCode = (error: unknown) => (error as { code?: string } | null)?.code

const isPopupBlocked = (error: unknown) => errorCode(error) === 'auth/popup-blocked'

/** A Google auth popup the user simply dismissed — not a real failure. */
function isPopupCancel(error: unknown): boolean {
  const code = errorCode(error)
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
}

/** Connecting with Google, for a button. `connect` returns whether it worked, and says why not. */
export function useConnect() {
  const controller = useSyncController()
  const toast = useToast()
  const [connecting, setConnecting] = useState(false)
  useEffect(() => controller?.prepareSignIn(), [controller])

  const connect = async (): Promise<boolean> => {
    if (!controller) return false
    setConnecting(true)
    try {
      await controller.signIn()
      return true
    } catch (error) {
      // A dismissed popup is a deliberate cancel, not an error worth alarming over.
      if (!isPopupCancel(error)) {
        toast.error(isPopupBlocked(error) ? t.sync.popupBlocked : t.sync.noGoogle)
      }
      return false
    } finally {
      setConnecting(false)
    }
  }
  return { connect, connecting }
}
