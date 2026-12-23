import { useRef, useState } from 'react'
import { profileLabel } from '@/domain/merge'
import { useProfilesState, useSession } from '@/hooks/session'
import { Button } from '@/components/ui/Button'
import { isolate } from '@/lib/bidi'
import { t } from '@/lib/i18n'
import { exportFileName, ImportError, parseImportFile } from '@/services/storage/exportImport'
import type { RestoredProfile } from '@/store/session'
import { downloadJson } from './download'

const shown = (name: string) => isolate(profileLabel(name))
const list = (names: string[]) => names.map(shown).join(t.common.comma)

/** "Restored Main, Second. Already here: Third." */
function restoredText(restored: RestoredProfile[], unreadable: number): string {
  const names = (status: RestoredProfile['status']) =>
    restored.filter((p) => p.status === status).map((p) => p.name)
  const [added, same] = [names('restored'), names('alreadyHere')]
  return [
    added.length > 0 ? t.backup.restored(list(added)) : t.backup.nothingToRestore,
    same.length > 0 ? t.backup.alreadyHere(list(same)) : '',
    unreadable > 0 ? t.backup.unreadable(unreadable) : '',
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
    const missing = unreadable.length > 0 ? ` ${t.backup.leftOut(list(unreadable))}` : ''
    if (file.profiles.length === 0) {
      setMessage({ text: t.backup.nothing + missing, failed: true })
      return
    }
    downloadJson(exportFileName('backup', new Date()), file)
    setMessage({
      text: t.backup.saved(file.profiles.length) + missing,
      failed: missing !== '',
    })
  }

  const backUpOne = () => {
    const file = session.buildExport()
    downloadJson(exportFileName(file.profile.name, new Date()), file)
    setMessage({ text: t.backup.savedOne(shown(file.profile.name)) })
  }

  const restore = async (file: File) => {
    try {
      const { profiles: saved, unreadable } = parseImportFile(JSON.parse(await file.text()))
      const restored = session.restoreProfiles(saved)
      setMessage(
        restored
          ? { text: restoredText(restored, unreadable), failed: unreadable > 0 }
          : { text: t.backup.notSaved, failed: true },
      )
    } catch (error) {
      const text = error instanceof ImportError ? error.message : t.backup.errors.notBackup
      setMessage({ text, failed: true })
    }
  }

  const unreadableCopies = session.unreadableCopies()

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body text-ink-muted">{t.backup.text}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={backUpAll}>{t.backup.everything}</Button>
        {count > 1 ? <Button onClick={backUpOne}>{t.backup.onlyThis}</Button> : null}
        <Button onClick={() => fileInput.current?.click()}>{t.backup.open}</Button>
        {unreadableCopies.length > 0 ? (
          <Button onClick={() => downloadJson('tollab-unreadable-data.json', unreadableCopies)}>
            {t.backup.downloadUnreadable}
          </Button>
        ) : null}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label={t.backup.file}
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
