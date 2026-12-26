import { useState, type ReactNode } from 'react'
import type { Semester } from '@/domain/model'
import { useSession } from '@/hooks/session'
import { useUndoable } from '@/hooks/useUndoable'
import { useToast } from '@/components/ui/Toast'
import { formatClock, formatYmd } from '@/lib/dates'
import { useNow } from '@/hooks/useNow'
import { t } from '@/lib/i18n'
import {
  applyMoodle,
  type MoodleChoices,
  type MoodleResult,
} from '@/services/importers/applyMoodle'
import type { MoodleCalendar } from '@/services/importers/moodle'
import { MoodlePreview } from './MoodlePreview'

/** A calendar of a whole degree is far smaller. Anything bigger would only freeze the page. */
const FILE_BYTES_MAX = 5_000_000

function summarize({ added, moved }: MoodleResult): string {
  const parts = [
    added > 0 ? t.moodle.added(added) : '',
    moved > 0 ? t.moodle.moved(moved) : '',
  ].filter(Boolean)
  return parts.length > 0 ? t.moodle.summary(parts.join(t.common.comma)) : ''
}

/**
 * Reads the calendar file Moodle exports, and lets the student pick what to save.
 * Everything happens on this device.
 */
export function useMoodleFile(
  semester: Semester | undefined,
  /** Gets what was saved, in words. */
  onDone: (summary: string) => void,
): {
  open: (file: File) => Promise<void>
  /** Why there is nothing to pick from. */
  status: string | null
  clearStatus: () => void
  preview: ReactNode
} {
  const session = useSession()
  const now = useNow()
  const undoable = useUndoable()
  const toast = useToast()
  const [calendar, setCalendar] = useState<MoodleCalendar | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  const open = async (file: File) => {
    setStatus(null)
    if (file.size > FILE_BYTES_MAX) {
      setStatus(t.import.fileFailed)
      return
    }
    try {
      const { readMoodleCalendar } = await import('@/services/importers/moodle')
      const read = readMoodleCalendar(await file.text())
      if (read.events.length > 0) setCalendar(read)
      else setStatus(t.moodle.noDeadlines)
    } catch (e) {
      setStatus(
        e instanceof Error && e.name === 'ImportReadError' ? e.message : t.import.fileFailed,
      )
    }
  }

  const save = (choices: MoodleChoices) => {
    if (!calendar || !semester) return
    // Applied to the data as it is now: a sync may have changed it under the preview.
    const { semesters } = session.appStore.getState().data
    const fresh = semesters.find((s) => s.id === semester.id) ?? semester
    const result = applyMoodle(fresh, calendar.events, choices, {
      date: formatYmd(now),
      time: formatClock(now),
    })
    const edit = () =>
      void session.updateProfile(session.profilesStore.getState().activeProfileId, (data) => ({
        ...data,
        semesters: data.semesters.map((s) => (s.id === semester.id ? result.semester : s)),
      }))
    const summary = summarize(result)
    if (summary) undoable(summary, edit)
    else {
      edit()
      toast.success(t.moodle.nothing)
    }
    setCalendar(null)
    onDone(summary)
  }

  return {
    open,
    status,
    clearStatus: () => setStatus(null),
    preview:
      calendar && semester ? (
        <MoodlePreview
          semester={semester}
          calendar={calendar}
          onImport={save}
          onCancel={() => setCalendar(null)}
        />
      ) : null,
  }
}
