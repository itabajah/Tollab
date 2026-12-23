import { useState } from 'react'
import { profileLabel } from '@/domain/merge'
import { useAppState, useProfilesState, useSession } from '@/hooks/session'
import { useSyncState } from '@/hooks/syncContext'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { useToast } from '@/components/ui/Toast'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { exportFileName } from '@/services/storage/exportImport'
import { downloadJson } from './download'

/** Apart from everything else, because deleting a profile can't be undone. */
export function DeleteProfileSection() {
  const [open, setOpen] = useState(false)
  return (
    <section aria-label={t.profile.deleteSection} className="mt-8 border-t border-line pt-5">
      <Button variant="danger" className="-ms-4" onClick={() => setOpen(true)}>
        {t.profile.deleteThis}
      </Button>
      {open ? <DeleteProfileDialog onClose={() => setOpen(false)} /> : null}
    </section>
  )
}

function DeleteProfileDialog({ onClose }: { onClose: () => void }) {
  const session = useSession()
  const toast = useToast()
  const profile = useProfilesState((s) => s.profiles.find((p) => p.id === s.activeProfileId))
  const isLast = useProfilesState((s) => s.profiles.length === 1)
  const semesters = useAppState((s) => s.data.semesters)
  const synced = useSyncState((s) => s.userEmail !== null)
  const [backedUp, setBackedUp] = useState(false)
  if (!profile) return null

  const courses = semesters.reduce((sum, semester) => sum + semester.courses.length, 0)

  const backUp = () => {
    const file = session.buildExport()
    downloadJson(exportFileName(file.profile.name, new Date()), file)
    setBackedUp(true)
  }

  const remove = () => {
    session.deleteProfile(profile.id)
    toast.success(t.profile.deleted)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title={t.profile.deleteTitle}>
      <div className="flex flex-col gap-3 text-body text-ink">
        <p>
          {fill(t.profile.holds(semesters.length, courses), {
            name: <bdi className="font-medium">{profileLabel(profile.name)}</bdi>,
          })}
        </p>
        {synced ? <p>{t.profile.deletedElsewhere}</p> : null}
        {isLast ? <p>{t.profile.isLast}</p> : null}
        <div className="mb-2 rounded-control bg-inset p-4">
          <p className="mb-3" role="status">
            {backedUp ? t.profile.backedUp : t.profile.wantCopy}
          </p>
          <Button onClick={backUp}>{backedUp ? t.profile.saveAgain : t.profile.saveBackup}</Button>
        </div>
      </div>
      <DialogActions>
        <Button variant="ghost" onClick={onClose} autoFocus>
          {t.common.cancel}
        </Button>
        <Button variant="destructive" onClick={remove}>
          {t.profile.deleteSection}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
