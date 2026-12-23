import { useState } from 'react'
import { useAppState, useProfilesState, useSession } from '@/hooks/session'
import { useSyncState } from '@/hooks/syncContext'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { useToast } from '@/components/ui/Toast'
import { exportFileName } from '@/services/storage/exportImport'
import { downloadJson } from './download'

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

/** Apart from everything else, because deleting a profile can't be undone. */
export function DeleteProfileSection() {
  const [open, setOpen] = useState(false)
  return (
    <section aria-label="Delete profile" className="mt-8 border-t border-line pt-5">
      <Button variant="danger" className="-ms-4" onClick={() => setOpen(true)}>
        Delete this profile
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
    toast.success('Profile deleted')
    onClose()
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title="Delete this profile?">
      <div className="flex flex-col gap-3 text-[15px] text-ink">
        <p>
          <bdi className="font-medium">{profile.name}</bdi> holds{' '}
          {plural(semesters.length, 'semester')} and {plural(courses, 'course')}. Deleting it can’t
          be undone.
        </p>
        {synced ? <p>It is also deleted from your other devices.</p> : null}
        {isLast ? <p>It is your only profile, so you will start again with an empty one.</p> : null}
        <div className="mb-2 rounded-control bg-inset p-4">
          <p className="mb-3" role="status">
            {backedUp
              ? 'The backup is in your downloads. “Open a backup” brings the profile back.'
              : 'You may want a copy first, in case you need it later.'}
          </p>
          <Button onClick={backUp}>{backedUp ? 'Save it again' : 'Save a backup'}</Button>
        </div>
      </div>
      <DialogActions>
        <Button variant="ghost" onClick={onClose} autoFocus>
          Cancel
        </Button>
        <Button variant="destructive" onClick={remove}>
          Delete profile
        </Button>
      </DialogActions>
    </Dialog>
  )
}
