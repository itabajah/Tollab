import { useMemo, useState, type ReactNode } from 'react'
import { VALIDATION_LIMITS, type Course } from '@/domain/model'
import { parseQuickAdd } from '@/domain/quickAdd'
import { addDays, formatYmd, parseYmd } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { useAppActions } from '@/hooks/session'
import { useCourses } from '@/hooks/useSemester'
import { useNow } from '@/hooks/useNow'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, TextArea } from '@/components/ui/Field'
import { MoodleImport } from '@/features/import/MoodleImport'
import { EmptyNote, TextButton } from '@/components/ui/Section'
import { t } from '@/lib/i18n'

/** One line of text becomes homework; the buttons below correct what was read from it. */
export function AddHomeworkDialog({
  open,
  courseId,
  onOpenChange,
  onAddCourse,
}: {
  open: boolean
  /** The course whose page this was opened from. */
  courseId?: string | undefined
  onOpenChange: (open: boolean) => void
  onAddCourse: () => void
}) {
  const courses = useCourses()
  const [moodle, setMoodle] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    // On opening, not on closing: the window is still visible while it fades out.
    if (open) setMoodle(false)
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={moodle ? t.homework.fromMoodle : t.homework.add}
    >
      {moodle ? (
        <MoodleImport onDone={() => onOpenChange(false)} />
      ) : courses.length === 0 ? (
        <>
          <EmptyNote>{t.homework.needsCourse}</EmptyNote>
          <Button variant="primary" className="w-full" onClick={onAddCourse}>
            {t.homework.addCourse}
          </Button>
        </>
      ) : (
        <AddHomeworkForm
          courses={courses}
          from={courseId}
          onDone={() => onOpenChange(false)}
          onMoodle={() => setMoodle(true)}
        />
      )}
    </Dialog>
  )
}

/** "Tomorrow", "Sunday" and "In a week", without two buttons for one day. */
function dueChoices(now: Date): Array<{ label: string; date: string }> {
  const untilSunday = 7 - now.getDay()
  return [
    { label: t.common.tomorrow, days: 1 },
    ...(untilSunday > 1 && untilSunday < 7
      ? [{ label: t.dates.weekday(0), days: untilSunday }]
      : []),
    { label: t.homework.inAWeek, days: 7 },
  ].map(({ label, days }) => ({ label, date: formatYmd(addDays(now, days)) }))
}

function AddHomeworkForm({
  courses,
  from,
  onDone,
  onMoodle,
}: {
  courses: Course[]
  from: string | undefined
  onDone: () => void
  onMoodle: () => void
}) {
  const now = useNow()
  const undoable = useUndoable()
  const { addHomework, updateHomework, addHomeworkLink } = useAppActions()
  const [text, setText] = useState('')
  // What the user picked by hand; null leaves it to the text.
  const [pickedCourse, setPickedCourse] = useState<string | null>(null)
  const [pickedDate, setPickedDate] = useState<string | null>(null)
  const [pickedTime, setPickedTime] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [notes, setNotes] = useState('')
  const [link, setLink] = useState('')
  const [tried, setTried] = useState(false)

  const read = useMemo(() => parseQuickAdd(text, courses, now), [text, courses, now])
  const unsure = pickedCourse === null && read.courseIds.length > 1
  const courseId =
    pickedCourse ??
    (read.courseIds.length === 1
      ? read.courseIds[0]
      : unsure
        ? undefined
        : (from ?? (courses.length === 1 ? courses[0]!.id : undefined)))
  const course = courses.find((c) => c.id === courseId)
  const dueDate = pickedDate ?? read.dueDate
  const dueTime = dueDate ? (pickedTime ?? read.dueTime) : ''
  const title = read.title.trim()
  const due = parseYmd(dueDate)

  const titleError = tried && !title ? t.homework.writeTitle : null
  const courseError = tried && !course ? t.homework.pickCourse : null
  const linkError = link.trim().length > VALIDATION_LIMITS.URL_MAX ? t.homework.linkTooLong : null

  const submit = () => {
    setTried(true)
    if (!title || !course || linkError) return
    undoable(t.homework.added(title), () => {
      const id = addHomework(course.id, title, dueDate, dueTime)
      if (id === null) return
      if (notes.trim()) updateHomework(course.id, id, { notes })
      if (link.trim()) addHomeworkLink(course.id, id, link.trim())
    })
    onDone()
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Field label={t.homework.typeIt} error={titleError}>
        {(id) => (
          <Input
            id={id}
            dir="auto"
            autoFocus
            autoComplete="off"
            enterKeyHint="done"
            value={text}
            maxLength={VALIDATION_LIMITS.HOMEWORK_TITLE_MAX}
            placeholder={t.homework.example}
            aria-invalid={titleError ? true : undefined}
            onChange={(e) => setText(e.target.value)}
            className="!py-3 !text-lg"
          />
        )}
      </Field>

      <div
        aria-live="polite"
        {...(course ? courseColors(course.color) : {})}
        className={cn(
          'rounded-card px-4 py-3',
          course ? 'course-colors bg-course-tint text-course-deep' : 'bg-inset text-ink',
        )}
      >
        <p className="text-lg font-bold break-words">
          {title ? <bdi>{title}</bdi> : t.homework.nothingWritten}
        </p>
        <p>
          {course ? (
            <bdi>{course.name}</bdi>
          ) : unsure ? (
            t.homework.whichCourse
          ) : (
            t.homework.noCourse
          )}
        </p>
        <p className="font-medium">
          {due
            ? t.homework.dueOn([t.dates.long(due), dueTime].filter(Boolean).join(t.common.comma))
            : t.homework.noDueDate}
        </p>
      </div>

      <Choices label={t.homework.course} error={courseError}>
        {courses.map((c) => (
          <Chip key={c.id} selected={c.id === courseId} onClick={() => setPickedCourse(c.id)}>
            <span
              aria-hidden="true"
              {...courseColors(c.color)}
              className="course-colors size-2.5 shrink-0 rounded-full bg-course"
            />
            <bdi className="truncate">{c.name}</bdi>
          </Chip>
        ))}
      </Choices>

      <Choices label={t.homework.dueLabel}>
        {dueChoices(now).map(({ label, date }) => (
          <Chip
            key={label}
            selected={dueDate === date}
            onClick={() => setPickedDate(dueDate === date ? '' : date)}
          >
            {label}
          </Chip>
        ))}
        <ChipField label={t.common.date}>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setPickedDate(e.target.value)}
            className="bg-transparent outline-none"
          />
        </ChipField>
        <ChipField label={t.common.timeOptional} disabled={!dueDate}>
          <input
            type="time"
            value={dueTime}
            disabled={!dueDate}
            onChange={(e) => setPickedTime(e.target.value)}
            className="bg-transparent outline-none"
          />
        </ChipField>
      </Choices>

      {more ? (
        <>
          <Field label={t.common.notes}>
            {(id) => (
              <TextArea
                id={id}
                dir="auto"
                value={notes}
                maxLength={VALIDATION_LIMITS.NOTES_MAX}
                onChange={(e) => setNotes(e.target.value)}
              />
            )}
          </Field>
          <Field label={t.homework.link} error={linkError}>
            {(id) => (
              <Input
                id={id}
                dir="ltr"
                inputMode="url"
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
            )}
          </Field>
        </>
      ) : (
        <TextButton className="-my-2 self-start" onClick={() => setMore(true)}>
          {t.homework.addNotes}
        </TextButton>
      )}

      <TextButton className="-my-2 self-start" onClick={onMoodle}>
        {t.homework.importFromMoodle}
      </TextButton>

      {/* Stays in reach on a phone, where the choices are taller than the window. */}
      <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 bg-panel px-5 pt-3 pb-5">
        <Button type="submit" variant="primary" size="lg" className="w-full">
          {t.homework.add}
        </Button>
      </div>
    </form>
  )
}

function Choices({
  label,
  error,
  children,
}: {
  label: string
  error?: string | null
  children: ReactNode
}) {
  return (
    <fieldset>
      <legend className="label-caps mb-2 text-ink-muted">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-error-text">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}

const chipClass =
  'flex min-h-11 max-w-full items-center gap-2 rounded-full border px-4 text-body font-medium transition-colors'

function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        chipClass,
        selected
          ? 'border-accent bg-accent text-on-accent'
          : 'border-line-strong text-ink hover:bg-inset',
      )}
    >
      {children}
    </button>
  )
}

function ChipField({
  label,
  disabled = false,
  children,
}: {
  label: string
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <label
      className={cn(
        chipClass,
        'border-line-strong text-ink focus-within:ring-2 focus-within:ring-focus',
        disabled && 'opacity-50',
      )}
    >
      {label}
      {children}
    </label>
  )
}
