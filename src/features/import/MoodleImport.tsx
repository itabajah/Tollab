import { useRef, useState } from 'react'
import type { Semester } from '@/domain/model'
import { useSession } from '@/hooks/session'
import { useSemester } from '@/hooks/useSemester'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { formatClock, formatYmd } from '@/lib/dates'
import { useNow } from '@/hooks/useNow'
import {
  applyMoodle,
  type MoodleChoices,
  type MoodleResult,
} from '@/services/importers/applyMoodle'
import type { MoodleCalendar } from '@/services/importers/moodle'
import { MoodlePreview } from './MoodlePreview'

const howMany = (n: number) => (n === 1 ? '1 piece of homework' : `${n} pieces of homework`)

function summarize({ added, moved }: MoodleResult): string {
  const parts = [
    added > 0 ? `added ${howMany(added)}` : '',
    moved > 0 ? `moved ${moved === 1 ? '1 due date' : `${moved} due dates`}` : '',
  ].filter(Boolean)
  return parts.length > 0 ? `From Moodle: ${parts.join(', ')}` : ''
}

/** Opens the calendar file Moodle exports and adds its deadlines as homework. */
export function MoodleImport({ onDone }: { onDone: () => void }) {
  const semester = useSemester()
  if (!semester) return null
  if (semester.courses.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        Homework belongs to a course. Add your courses first, then open your Moodle calendar here.
      </p>
    )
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
      else setStatus('There are no deadlines in this file. Nothing was changed.')
    } catch (e) {
      setStatus(
        e instanceof Error && e.name === 'ImportReadError'
          ? e.message
          : 'Could not read this file.',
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
      toast.success('No homework was added or moved')
    }
    setCalendar(null)
    onDone()
  }

  return (
    <div>
      <p className="mb-2 text-sm text-ink-muted">
        In Moodle, open Calendar, choose Export calendar, pick all events and the longest time
        range, and press Export. Then open the downloaded file here. You see what is in it before
        anything is saved. Moodle leaves out older homework, and you can repeat this whenever Moodle
        has something new.
      </p>
      <Button variant="secondary" onClick={() => fileInput.current?.click()}>
        Open Moodle file
      </Button>
      <input
        ref={fileInput}
        type="file"
        accept=".ics,text/calendar"
        aria-label="Moodle calendar file"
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
