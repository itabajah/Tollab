import { useRef, useState } from 'react'
import type { Semester } from '@/domain/model'
import { useSession } from '@/hooks/session'
import { useSemester } from '@/hooks/useSemester'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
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

function summarize({ added, moved }: MoodleResult): string {
  const parts = [
    added > 0 ? t.moodle.added(added) : '',
    moved > 0 ? t.moodle.moved(moved) : '',
  ].filter(Boolean)
  return parts.length > 0 ? t.moodle.summary(parts.join(t.common.comma)) : ''
}

/** Opens the calendar file Moodle exports and adds its deadlines as homework. */
export function MoodleImport({ onDone }: { onDone: () => void }) {
  const semester = useSemester()
  if (!semester) return null
  if (semester.courses.length === 0) {
    return <p className="text-sm text-ink-muted">{t.moodle.needsCourses}</p>
  }
  return <MoodleFile key={semester.id} semester={semester} onDone={onDone} />
}

function MoodleFile({ semester, onDone }: { semester: Semester; onDone: () => void }) {
  const session = useSession()
  const now = useNow()
  const undoable = useUndoable()
  const toast = useToast()
  const fileInput = useRef<HTMLInputElement>(null)
  const [calendar, setCalendar] = useState<MoodleCalendar | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  const open = async (file: File) => {
    setStatus(null)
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
    if (!calendar) return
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
    onDone()
  }

  return (
    <div>
      <p className="mb-3 text-body text-ink-muted">{t.moodle.howTo}</p>
      <Button variant="secondary" onClick={() => fileInput.current?.click()}>
        {t.moodle.open}
      </Button>
      <input
        ref={fileInput}
        type="file"
        accept=".ics,text/calendar"
        aria-label={t.moodle.file}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          // Lets the same file be chosen again after it changed.
          e.target.value = ''
          if (file) void open(file)
        }}
      />
      {status ? (
        <p role="status" className="mt-2 text-sm text-ink-muted">
          {status}
        </p>
      ) : null}
      {calendar ? (
        <MoodlePreview
          semester={semester}
          calendar={calendar}
          onImport={save}
          onCancel={() => setCalendar(null)}
        />
      ) : null}
    </div>
  )
}
