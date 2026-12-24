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
import { t } from '@/lib/i18n'
import { searchCatalog } from '@/services/importers/addFromCatalog'
import type { CatalogEntry } from '@/services/importers/catalog'
import { CatalogCourse } from './CatalogCourse'
import { useCatalog } from './useCatalog'

/** Finds the course in the Technion catalog, or takes just a name; its page has the rest. */
export function AddCourseDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const semester = useSemester()
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t.courses.add}>
      {/* A course picked for one semester must not end up in another. */}
      <AddCourseForm key={semester?.id} onDone={() => onOpenChange(false)} />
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
    if (!name.trim()) return setError(t.courses.enterName)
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

  if (picked && semester && catalog.state === 'ready') {
    return (
      <CatalogCourse
        entry={picked}
        catalog={catalog.entries}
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
      <Field label={t.courses.name} hint={t.courses.hints[catalog.state]} error={error}>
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
        <section aria-label={t.courses.fromCatalog}>
          <Rows>
            {found.map((entry) => (
              <li key={entry.number}>
                <button
                  type="button"
                  onClick={() => setPicked(entry)}
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xs py-2 text-start text-body hover:underline"
                >
                  <bdi className="min-w-0 font-medium break-words text-ink">{entry.name}</bdi>
                  <span className="shrink-0 text-sm text-ink-muted">{entry.number}</span>
                </button>
              </li>
            ))}
          </Rows>
        </section>
      ) : null}
      <Field label={t.courses.numberOptional}>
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
          {t.common.cancel}
        </Button>
        <Button type="submit" variant="primary">
          {t.courses.addCourse}
        </Button>
      </DialogActions>
    </form>
  )
}
