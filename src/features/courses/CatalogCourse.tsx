import { Fragment, useId, useState } from 'react'
import { classLabel } from '@/domain/classType'
import { canonicalCourseNumber } from '@/domain/courseIdentity'
import type { Semester } from '@/domain/model'
import { formatDay } from '@/lib/dates'
import { useSession } from '@/hooks/session'
import { navigate } from '@/hooks/useRoute'
import { useUndoable } from '@/hooks/useUndoable'
import { t } from '@/lib/i18n'
import { catalogGroups, catalogImport } from '@/services/importers/addFromCatalog'
import { applyImport } from '@/services/importers/applyImport'
import type { CatalogClass, CatalogEntry } from '@/services/importers/catalog'
import type { SemesterCalendar } from '@/services/importers/catalogSource'
import { Button } from '@/components/ui/Button'
import { DialogActions } from '@/components/ui/Dialog'

/** No group has this name, so none of the classes are taken. */
const NO_GROUP = 'none'

const classTime = (c: CatalogClass) => t.dates.weekdayTime(c.day, t.dates.range(c.start, c.end))

/** What the catalog knows about one course, and which group's classes to take. */
export function CatalogCourse({
  entry,
  semester,
  loadDates,
  onBack,
  onDone,
}: {
  entry: CatalogEntry
  semester: Semester
  loadDates: () => Promise<SemesterCalendar | null>
  onBack: () => void
  onDone: () => void
}) {
  const session = useSession()
  const undoable = useUndoable()
  const name = useId()
  const groups = catalogGroups(entry)
  const [group, setGroup] = useState(groups.length === 1 ? groups[0]!.group : null)
  const [busy, setBusy] = useState(false)

  const isThis = (course: { number: string }) =>
    canonicalCourseNumber(course.number) === canonicalCourseNumber(entry.number)
  const exists = semester.courses.some(isThis)

  const save = async () => {
    setBusy(true)
    // Classes without dates would repeat all year.
    const dates = semester.startDate && semester.endDate ? null : await loadDates()
    const imported = catalogImport(entry, group ?? NO_GROUP, semester, dates)
    const profileId = session.profilesStore.getState().activeProfileId
    undoable(exists ? t.courses.updated(entry.name) : t.courses.added(entry.name), () =>
      session.updateProfile(profileId, (data) => applyImport(data, imported, {}, semester.id).data),
    )
    const course = session.appStore
      .getState()
      .data.semesters.find((s) => s.id === semester.id)
      ?.courses.find(isThis)
    onDone()
    if (course) navigate({ screen: 'course', courseId: course.id })
  }

  const facts = [entry.number, entry.points ? t.courses.points(entry.points) : '', entry.faculty]
  const dates = [
    ...entry.midterms.map((m) => ({
      label: m.moed === 'A' ? t.exam.midterm : t.exam.midtermMoed(m.moed),
      date: m.date,
      note: m.note,
    })),
    { label: t.exam.moed('A'), date: entry.exams.moedA, note: entry.examNotes.A },
    { label: t.exam.moed('B'), date: entry.exams.moedB, note: entry.examNotes.B },
  ].filter(({ date }) => date)
  const restricted = [entry.examNotes.A, entry.examNotes.B].some(Boolean)

  const option = (value: string, title: string, classes: CatalogClass[]) => (
    <label key={value} className="flex cursor-pointer items-start gap-3 py-3 text-body text-ink">
      <input
        type="radio"
        name={name}
        value={value}
        checked={group === value}
        onChange={() => setGroup(value)}
        className="mt-0.5 size-5 shrink-0 accent-accent"
      />
      <span className="min-w-0">
        <span className="font-medium">{title}</span>
        {classes.map((c, i) => (
          <span key={i} className="block text-sm text-ink-muted">
            {classTime(c)}
            {classLabel(c) ? (
              <>
                {t.common.comma}
                <bdi>{classLabel(c)}</bdi>
              </>
            ) : null}
            {c.lecturer ? (
              <>
                {t.common.comma}
                <bdi>{c.lecturer}</bdi>
              </>
            ) : null}
          </span>
        ))}
      </span>
    </label>
  )

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div>
        <h3 className="text-lg leading-snug font-semibold text-ink">
          <bdi>{entry.name}</bdi>
        </h3>
        <p className="text-sm text-ink-muted">
          {facts.filter(Boolean).map((fact, i) => (
            <Fragment key={i}>
              {i > 0 ? t.common.comma : null}
              <bdi>{fact}</bdi>
            </Fragment>
          ))}
        </p>
      </div>
      {dates.length > 0 ? (
        <ul className="text-body text-ink">
          {dates.map(({ label, date, note }, i) => (
            <li key={i}>
              {label}: {formatDay(date)}
              {note ? (
                <span className="block text-sm text-ink-muted">
                  <bdi>{note}</bdi>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {restricted ? (
        <p className="rounded-card bg-warning-bg p-3 text-sm text-warning-text">
          {t.courses.someStudents}
        </p>
      ) : null}
      {groups.length === 0 ? (
        <p className="text-body text-ink-muted">{t.courses.noClassTimes}</p>
      ) : (
        <fieldset>
          <legend className="font-medium text-ink">{t.courses.yourGroup}</legend>
          <div className="divide-y divide-line">
            {groups.map((g) => option(g.group, t.courses.group(g.group), g.classes))}
            {exists ? null : option(NO_GROUP, t.courses.dontKnow, [])}
          </div>
        </fieldset>
      )}
      {exists ? <p className="text-sm text-ink-muted">{t.courses.alreadyHere}</p> : null}
      <DialogActions>
        <Button variant="ghost" className="me-auto" onClick={onBack}>
          {t.common.back}
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={busy}
          disabled={groups.length > 0 && group === null}
        >
          {exists ? t.courses.updateCourse : t.courses.addCourse}
        </Button>
      </DialogActions>
    </form>
  )
}
