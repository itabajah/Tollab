import { useEffect, useState } from 'react'
import { useSyncController, useSyncState } from '@/hooks/syncContext'
import { useToast } from '@/components/ui/Toast'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { useSession } from '@/hooks/session'
import { cn } from '@/lib/cn'

interface StatusMeta {
  label: string
  dot: string
  /** Shown in Settings when the user can do something about it. */
  help?: string
  pulse?: boolean
}

const STATUS_META: Record<string, StatusMeta> = {
  unavailable: { label: 'Cloud sync unavailable', dot: 'bg-ink-faint' },
  idle: { label: 'Not connected', dot: 'bg-ink-faint' },
  connecting: { label: 'Connecting…', dot: 'bg-status-warning', pulse: true },
  syncing: { label: 'Syncing…', dot: 'bg-status-warning', pulse: true },
  synced: { label: 'Synced', dot: 'bg-status-success' },
  offline: { label: 'Offline', dot: 'bg-ink-faint' },
  error: { label: 'Sync error', dot: 'bg-status-error' },
  outdated: {
    label: 'Sync paused',
    dot: 'bg-status-error',
    help: 'Your cloud data was saved by a newer version of Tollab. Reload this page to continue syncing.',
  },
  unreadable: {
    label: 'Sync paused',
    dot: 'bg-status-error',
    help: 'Your cloud data can’t be read, so Tollab won’t overwrite it. Changes are still saved on this device.',
  },
}

const metaFor = (status: string): StatusMeta => STATUS_META[status] ?? STATUS_META.idle!

function StatusDot({ status }: { status: string }) {
  const meta = metaFor(status)
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-2 shrink-0 rounded-full',
        meta.dot,
        meta.pulse && 'animate-pulse',
      )}
    />
  )
}

/** A Google auth popup the user simply dismissed — not a real failure. */
function isPopupCancel(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
}

/** The live sync state in a few words; nothing in a build without cloud sync. */
export function CloudHeaderStatus({ small = false }: { small?: boolean }) {
  const status = useSyncState((s) => s.status)
  const email = useSyncState((s) => s.userEmail)
  if (status === 'unavailable') return null
  const label = status === 'synced' && email ? 'Synced' : metaFor(status).label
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
    return (
      <p className="text-xs text-ink-faint">
        Cloud sync is unavailable in this build. Your data is saved locally.
      </p>
    )
  }

  const signedIn = email !== null
  const meta = metaFor(status)

  const connect = async () => {
    setPending(true)
    try {
      await controller.signIn()
    } catch (error) {
      // A dismissed popup is a deliberate cancel, not an error worth alarming over.
      if (!isPopupCancel(error)) {
        toast.error('Couldn’t reach Google — check your connection and try again.')
      }
    } finally {
      setPending(false)
    }
  }

  const replaceCloud = async () => {
    const ok = await confirm({
      title: 'Replace Cloud Data?',
      message: 'Replace the unreadable cloud copy with the data on this device?',
      description:
        'Your other devices will sync with it. The old cloud copy can be downloaded under Backup.',
      confirmLabel: 'Replace',
      dangerous: true,
    })
    if (!ok) return
    setPending(true)
    try {
      await controller.replaceCloud()
    } catch {
      toast.error('Couldn’t replace the cloud copy. Nothing was changed.')
    } finally {
      setPending(false)
    }
  }

  const disconnect = async () => {
    setPending(true)
    try {
      await controller.signOut()
      setLeaving(false)
      toast.info('Disconnected. Your data is still on this device.')
    } catch {
      // Mirror connect(): surface a failed sign-out instead of leaving it as an
      // unhandled rejection with no feedback.
      toast.error('Couldn’t sign out — check your connection and try again.')
    } finally {
      setPending(false)
    }
  }

  const disconnectAndRemove = async () => {
    setPending(true)
    try {
      const result = await controller.signOutAndForget()
      if (result === 'notSynced') {
        toast.error('Nothing was removed: not everything is in the cloud yet.', {
          description: 'You are still connected. Check your connection and try again.',
        })
      } else if (result === 'timing') {
        toast.error('Nothing was removed: a study session is still being timed.', {
          description: 'Finish or stop it on the Today screen first.',
        })
      } else {
        setLeaving(false)
        if (result === 'removed') toast.success('Disconnected, and removed from this device')
        else toast.error('Disconnected, but your data changed just now, so it was not removed.')
      }
    } catch {
      toast.error('Couldn’t sign out. Nothing was removed. Check your connection and try again.')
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
            {meta.label} — <span className="font-medium">{email}</span>
          </span>
        ) : (
          meta.label
        )}
      </p>
      {signedIn && meta.help ? <p className="text-xs text-ink-muted">{meta.help}</p> : null}
      {signedIn && accountSwitched ? (
        <p className="text-xs text-ink-muted">
          Each account has its own data. The previous account’s data is kept on this device and
          comes back when you sign in with that account.
        </p>
      ) : null}
      {signedIn && status === 'unreadable' ? (
        <Button variant="danger" loading={pending} onClick={() => void replaceCloud()}>
          Replace cloud copy with this device’s data
        </Button>
      ) : null}
      {signedIn ? (
        <Button variant="secondary" loading={pending} onClick={() => setLeaving(true)}>
          Disconnect
        </Button>
      ) : (
        <Button variant="primary" loading={pending} onClick={() => void connect()}>
          Sign in with Google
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
    <Dialog
      open
      onOpenChange={(open) => !open && !pending && onCancel()}
      title="Keep a copy on this device?"
    >
      <div className="mb-4 flex flex-col gap-3 text-body text-ink">
        <p>
          If other people use this device, remove your data from it. Otherwise they can see your
          data, and what they change goes into your account the next time you connect.
        </p>
        <p>Your data stays in the cloud and comes back when you sign in again.</p>
        {hasUnreadable ? (
          <p className="text-error-text">
            This device also has data Tollab couldn’t read. It is not in the cloud, and removing
            deletes it for good. To keep it, first choose “Download unreadable data” in Settings.
          </p>
        ) : null}
      </div>
      <DialogActions>
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" loading={pending} onClick={onRemove}>
          Remove it
        </Button>
        <Button variant="primary" disabled={pending} onClick={onKeep}>
          Keep a copy
        </Button>
      </DialogActions>
    </Dialog>
  )
}
