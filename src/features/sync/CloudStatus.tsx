import { useEffect, useState } from 'react'
import { useSyncController, useSyncState } from '@/hooks/syncContext'
import { useToast } from '@/components/ui/Toast'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { useSession } from '@/hooks/session'
import { cn } from '@/lib/cn'
import { t, type Messages } from '@/lib/i18n'

type Status = keyof Messages['sync']['status']

const DOTS: Readonly<Record<Status, string>> = {
  unavailable: 'bg-ink-faint',
  idle: 'bg-ink-faint',
  connecting: 'bg-status-warning animate-pulse',
  syncing: 'bg-status-warning animate-pulse',
  synced: 'bg-status-success',
  offline: 'bg-ink-faint',
  error: 'bg-status-error',
  outdated: 'bg-status-error',
  unreadable: 'bg-status-error',
}

/** Shown in Settings when the user can do something about it. */
const helpFor = (status: Status) =>
  status === 'outdated'
    ? t.sync.outdatedHelp
    : status === 'unreadable'
      ? t.sync.unreadableHelp
      : null

function StatusDot({ status }: { status: Status }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-2 shrink-0 rounded-full', DOTS[status])}
    />
  )
}

const errorCode = (error: unknown) => (error as { code?: string } | null)?.code

const isPopupBlocked = (error: unknown) => errorCode(error) === 'auth/popup-blocked'

/** A Google auth popup the user simply dismissed — not a real failure. */
function isPopupCancel(error: unknown): boolean {
  const code = errorCode(error)
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
}

/** The live sync state in a few words; nothing in a build without cloud sync. */
export function CloudHeaderStatus({ small = false }: { small?: boolean }) {
  const status = useSyncState((s) => s.status)
  if (status === 'unavailable') return null
  const label = t.sync.status[status]
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-faint" title={label}>
      <StatusDot status={status} />
      <span className={cn(small && 'sr-only')}>{label}</span>
    </span>
  )
}

/** The full cloud-sync block for the Settings → Profile tab. */
export function CloudStatus() {
  const controller = useSyncController()
  const status = useSyncState((s) => s.status)
  const email = useSyncState((s) => s.userEmail)
  const accountSwitched = useSyncState((s) => s.accountSwitched)
  const toast = useToast()
  const confirm = useConfirm()
  const [pending, setPending] = useState(false)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => controller?.prepareSignIn(), [controller])

  if (!controller || status === 'unavailable') {
    return <p className="text-xs text-ink-faint">{t.sync.unavailable}</p>
  }

  const signedIn = email !== null
  const label = t.sync.status[status]
  const help = helpFor(status)

  const connect = async () => {
    setPending(true)
    try {
      await controller.signIn()
    } catch (error) {
      // A dismissed popup is a deliberate cancel, not an error worth alarming over.
      if (!isPopupCancel(error)) {
        toast.error(isPopupBlocked(error) ? t.sync.popupBlocked : t.sync.noGoogle)
      }
    } finally {
      setPending(false)
    }
  }

  const replaceCloud = async () => {
    const ok = await confirm({
      title: t.sync.replaceTitle,
      message: t.sync.replaceQuestion,
      description: t.sync.replaceText,
      confirmLabel: t.sync.replace,
      dangerous: true,
    })
    if (!ok) return
    setPending(true)
    try {
      await controller.replaceCloud()
    } catch {
      toast.error(t.sync.replaceFailed)
    } finally {
      setPending(false)
    }
  }

  const disconnect = async () => {
    setPending(true)
    try {
      await controller.signOut()
      setLeaving(false)
      toast.info(t.sync.disconnected)
    } catch {
      // Mirror connect(): surface a failed sign-out instead of leaving it as an
      // unhandled rejection with no feedback.
      toast.error(t.sync.signOutFailed)
    } finally {
      setPending(false)
    }
  }

  const disconnectAndRemove = async () => {
    setPending(true)
    try {
      const result = await controller.signOutAndForget()
      if (result === 'notSynced') {
        toast.error(t.sync.notSynced, {
          description: t.sync.notSyncedHelp,
        })
      } else if (result === 'timing') {
        toast.error(t.sync.timing, {
          description: t.sync.timingHelp,
        })
      } else {
        setLeaving(false)
        if (result === 'removed') toast.success(t.sync.removed)
        else toast.error(t.sync.changedJustNow)
      }
    } catch {
      toast.error(t.sync.removeFailed)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Label + dot reflect the LIVE status (syncing / offline / error), with the
          account as a secondary detail — so failures aren't masked by "Synced". */}
      <p className="flex items-center gap-2 text-sm text-ink">
        <StatusDot status={status} />
        {signedIn ? (
          <span>
            {label} — <bdi className="font-medium">{email}</bdi>
          </span>
        ) : (
          label
        )}
      </p>
      {signedIn && help ? <p className="text-xs text-ink-muted">{help}</p> : null}
      {signedIn && accountSwitched ? (
        <p className="text-xs text-ink-muted">{t.sync.accounts}</p>
      ) : null}
      {signedIn && status === 'unreadable' ? (
        <Button variant="danger" loading={pending} onClick={() => void replaceCloud()}>
          {t.sync.replaceCopy}
        </Button>
      ) : null}
      {signedIn ? (
        <Button variant="secondary" loading={pending} onClick={() => setLeaving(true)}>
          {t.sync.disconnect}
        </Button>
      ) : (
        <Button variant="primary" loading={pending} onClick={() => void connect()}>
          {t.sync.signIn}
        </Button>
      )}
      {leaving && signedIn ? (
        <DisconnectDialog
          pending={pending}
          onKeep={() => void disconnect()}
          onRemove={() => void disconnectAndRemove()}
          onCancel={() => setLeaving(false)}
        />
      ) : null}
    </div>
  )
}

function DisconnectDialog({
  pending,
  onKeep,
  onRemove,
  onCancel,
}: {
  pending: boolean
  onKeep: () => void
  onRemove: () => void
  onCancel: () => void
}) {
  const hasUnreadable = useSession().unreadableCopies().length > 0
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onCancel()} title={t.sync.keepTitle}>
      <div className="mb-4 flex flex-col gap-3 text-body text-ink">
        <p>{t.sync.keepShared}</p>
        <p>{t.sync.keepCloud}</p>
        {hasUnreadable ? <p className="text-error-text">{t.sync.keepUnreadable}</p> : null}
      </div>
      <DialogActions>
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button variant="danger" loading={pending} onClick={onRemove}>
          {t.sync.removeIt}
        </Button>
        <Button variant="primary" disabled={pending} onClick={onKeep}>
          {t.sync.keepCopy}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
