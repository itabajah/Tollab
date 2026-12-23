import { useMemo, useState } from 'react'
import { VALIDATION_LIMITS } from '@/domain/model'
import { createCourse } from '@/domain/course'
import { hueFromColor, nextCourseColor } from '@/domain/colors'
import { useAppActions, useAppState } from '@/hooks/session'
import { useCourses, useSemester } from '@/hooks/useSemester'
import { navigate } from '@/hooks/useRoute'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Rows } from '@/components/ui/Section'
import { searchCatalog } from '@/services/importers/addFromCatalog'
import type { CatalogEntry } from '@/services/importers/catalog'
import { CatalogCourse } from './CatalogCourse'
import { useCatalog, type CatalogState } from './useCatalog'

const HINTS: Readonly<Record<CatalogState['state'], string>> = {
  loading: 'Loading the Technion’s course list…',
  ready: 'Type part of the name, or the course number, to find it in the Technion catalog',
  missing: 'The Technion’s course list isn’t available for this semester. You can add it by hand.',
}

/** Finds the course in the Technion catalog, or takes just a name; its page has the rest. */
export function AddCourseDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Add a course">
      <AddCourseForm onDone={() => onOpenChange(false)} />
    </Dialog>
  )
}

function AddCourseForm({ onDone }: { onDone: () => void }) {
  const courses = useCourses()
  const settings = useAppState((s) => s.data.settings)
  const { addCourse } = useAppActions()
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [error, setError] = useState<string | null>(null)
  const semester = useSemester()
  const catalog = useCatalog(semester)
  const [picked, setPicked] = useState<CatalogEntry | null>(null)
  const found = useMemo(
    () => (catalog.state === 'ready' ? searchCatalog(catalog.entries, name, 8) : []),
    [catalog, name],
  )

  const add = () => {
    if (!name.trim()) return setError('Enter the name of the course')
    const color = nextCourseColor(
      courses.map((c) => c.color),
      settings,
    )
    const course = createCourse(
      {
        name: name.trim(),
        number: number.trim(),
        points: '',
        lecturer: '',
        faculty: '',
        location: '',
        grade: '',
        syllabus: '',
        notes: '',
        hue: hueFromColor(color),
        exams: {},
        schedule: [],
      },
      settings.colorTheme,
    )
    addCourse(course)
    onDone()
    navigate({ screen: 'course', courseId: course.id })
  }

  if (picked && semester) {
    return (
      <CatalogCourse
        entry={picked}
        semester={semester}
        loadDates={catalog.loadDates}
        onBack={() => setPicked(null)}
        onDone={onDone}
      />
    )
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        add()
      }}
    >
      <Field label="Course name" hint={HINTS[catalog.state]} error={error}>
        {(id) => (
          <Input
            id={id}
            dir="auto"
            autoFocus
            value={name}
            maxLength={VALIDATION_LIMITS.COURSE_NAME_MAX}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
          />
        )}
      </Field>
      {found.length > 0 ? (
        <section aria-label="From the Technion catalog">
          <Rows>
            {found.map((entry) => (
              <li key={entry.number}>
                <button
                  type="button"
                  onClick={() => setPicked(entry)}
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xs py-2 text-start text-[15px] hover:underline"
                >
                  <bdi className="min-w-0 font-medium break-words text-ink">{entry.name}</bdi>
                  <span className="shrink-0 text-sm text-ink-muted">{entry.number}</span>
                </button>
              </li>
            ))}
          </Rows>
        </section>
      ) : null}
      <Field label="Course number, optional">
        {(id) => (
          <Input
            id={id}
            inputMode="numeric"
            value={number}
            maxLength={VALIDATION_LIMITS.COURSE_NUMBER_MAX}
            onChange={(e) => setNumber(e.target.value)}
          />
        )}
      </Field>
      <DialogActions>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Add course
        </Button>
      </DialogActions>
    </form>
  )
}
