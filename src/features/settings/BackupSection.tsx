import { useRef, useState } from 'react'
import { useProfilesState, useSession } from '@/hooks/session'
import { Button } from '@/components/ui/Button'
import { isolate } from '@/lib/bidi'
import { exportFileName, ImportError, parseImportFile } from '@/services/storage/exportImport'
import type { RestoredProfile } from '@/store/session'
import { downloadJson } from './download'

const profiles = (count: number) => (count === 1 ? '1 profile' : `${count} profiles`)
const list = (names: string[]) => names.map(isolate).join(', ')

/** "Restored Main, Second. Already here: Third." */
function restoredText(restored: RestoredProfile[], unreadable: number): string {
  const names = (status: RestoredProfile['status']) =>
    restored.filter((p) => p.status === status).map((p) => p.name)
  const [added, same] = [names('restored'), names('alreadyHere')]
  return [
    added.length > 0 ? `Restored ${list(added)}.` : 'Nothing to restore.',
    same.length > 0 ? `Already here: ${list(same)}.` : '',
    unreadable > 0 ? `${profiles(unreadable)} in this file can’t be read.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/** Saves everything, or the open profile, to a file, and brings such a file back. */
export function BackupSection() {
  const session = useSession()
  const count = useProfilesState((s) => s.profiles.length)
  const fileInput = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null)

  const backUpAll = () => {
    const { file, unreadable } = session.buildBackup()
    const missing = unreadable.length > 0 ? ` Left out, can’t be read: ${list(unreadable)}.` : ''
    if (file.profiles.length === 0) {
      setMessage({ text: `There is nothing to back up.${missing}`, failed: true })
      return
    }
    downloadJson(exportFileName('backup', new Date()), file)
    setMessage({
      text: `Saved ${profiles(file.profiles.length)} to a file in your downloads.${missing}`,
      failed: missing !== '',
    })
  }

  const backUpOne = () => {
    const file = session.buildExport()
    downloadJson(exportFileName(file.profile.name, new Date()), file)
    setMessage({ text: `Saved ${isolate(file.profile.name)} to a file in your downloads.` })
  }

  const restore = async (file: File) => {
    try {
      const { profiles: saved, unreadable } = parseImportFile(JSON.parse(await file.text()))
      const restored = session.restoreProfiles(saved)
      setMessage(
        restored
          ? { text: restoredText(restored, unreadable), failed: unreadable > 0 }
          : { text: 'Nothing was restored, because it could not be saved.', failed: true },
      )
    } catch (error) {
      const text = error instanceof ImportError ? error.message : 'This is not a Tollab backup.'
      setMessage({ text, failed: true })
    }
  }

  const unreadableCopies = session.unreadableCopies()

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] text-ink-muted">
        Keep a copy of your data in a file, or move it to another browser. Opening a backup adds its
        profiles and never replaces what you have here.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={backUpAll}>Back up everything</Button>
        {count > 1 ? <Button onClick={backUpOne}>Back up only this profile</Button> : null}
        <Button onClick={() => fileInput.current?.click()}>Open a backup</Button>
        {unreadableCopies.length > 0 ? (
          <Button onClick={() => downloadJson('tollab-unreadable-data.json', unreadableCopies)}>
            Download unreadable data
          </Button>
        ) : null}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Backup file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void restore(file)
        }}
      />
      <p
        role="status"
        className={message?.failed ? 'text-sm text-error-text' : 'text-sm text-ink-muted'}
      >
        {message?.text}
      </p>
    </div>
  )
}
