import { useRef } from 'react'
import type { Semester } from '@/domain/model'
import { useSemester } from '@/hooks/useSemester'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { useMoodleFile } from './useMoodleFile'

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
  const { open, status, preview } = useMoodleFile(semester, onDone)
  const fileInput = useRef<HTMLInputElement>(null)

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
      {preview}
    </div>
  )
}
