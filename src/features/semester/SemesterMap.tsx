import type { ReactNode } from 'react'
import type { Course, Semester } from '@/domain/model'
import type { MapCell, MapHomework, MapWeek } from '@/domain/semesterMap'
import type { ExamNode } from '@/domain/examMode'
import { formatDay } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { courseHref, examHref } from '@/lib/route'

/** Weeks down the side on a phone, along the top where there is room. */
export function SemesterMap({
  semester,
  weeks: allWeeks,
  sideways,
}: {
  semester: Semester
  weeks: MapWeek[]
  sideways: boolean
}) {
  const hasOther = allWeeks.some((week) => week.cells.at(-1)!.exams.length > 0)
  const lines: Array<{ key: string; course: Course | null }> = [
    ...semester.courses.map((course) => ({ key: course.id, course })),
    ...(hasOther ? [{ key: 'other', course: null }] : []),
  ]
  const isEmpty = (week: MapWeek) =>
    week.cells.every((cell) => cell.homework.length === 0 && cell.exams.length === 0)
  // The free weeks before an exam show how much time there is to study.
  const lastExam = allWeeks
    .map((week) => week.cells.some((cell) => cell.exams.length > 0))
    .lastIndexOf(true)
  const weeks = allWeeks.filter(
    (week, i) =>
      i <= lastExam || week.number !== null || week.isNow || !semester.endDate || !isEmpty(week),
  )
  /** Along the top there is only room to name a month once. */
  const dateLabel = (week: MapWeek) => {
    const before = weeks[weeks.indexOf(week) - 1]
    const named = before && !before.isNow && before.start.getMonth() === week.start.getMonth()
    return sideways && named ? t.dates.shortInMonth(week.start) : t.dates.short(week.start)
  }
  const weekLabel = (week: MapWeek) => (
    <>
      {week.number === null ? null : (
        <span className={cn('font-semibold text-ink', sideways && 'block text-sm')}>
          {week.number}{' '}
        </span>
      )}
      <span className="whitespace-nowrap">{week.isNow ? t.semester.now : dateLabel(week)}</span>
    </>
  )
  const headClass = cn('font-normal text-ink-muted', sideways ? 'text-xs' : 'text-note')
  const nowClass = (week: MapWeek) => (week.isNow ? 'bg-inset' : undefined)
  const courseHead = (course: Course | null) =>
    course ? (
      <a
        href={courseHref(course.id)}
        {...courseColors(course.color)}
        className="course-colors font-semibold text-course-deep hover:underline"
      >
        {/* Phone columns are narrower than a word, so there the name runs upwards. */}
        <bdi
          className={
            sideways
              ? 'break-words'
              : 'inline-block max-h-40 max-w-[2.4em] overflow-hidden align-bottom [writing-mode:vertical-rl]'
          }
        >
          {course.name}
        </bdi>
      </a>
    ) : (
      t.semester.other
    )

  return (
    <>
      <div className="overflow-x-auto">
        {sideways ? (
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {/* The names stay in view when the weeks have to scroll. */}
                <td className="sticky start-0 min-w-36 bg-surface xl:w-44" />
                {weeks.map((week) => (
                  <th
                    key={week.start.getTime()}
                    scope="col"
                    className={cn(headClass, 'min-w-8 px-0.5 py-1.5 align-bottom', nowClass(week))}
                  >
                    {weekLabel(week)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map(({ key, course }, line) => (
                <tr key={key} className="border-t border-line">
                  <th
                    scope="row"
                    className="sticky start-0 bg-surface py-2.5 pe-3 text-start text-body"
                  >
                    {courseHead(course)}
                  </th>
                  {weeks.map((week) => (
                    <td key={week.start.getTime()} className={cn('text-center', nowClass(week))}>
                      <Cell cell={week.cells[line]!} course={course} target="h-8" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table
            className="w-full table-fixed border-collapse"
            // With large text or many courses it scrolls sideways instead of overlapping.
            style={{ minWidth: `${4.25 + lines.length * 2.1}rem` }}
          >
            <thead>
              <tr>
                <td className="w-17" />
                {lines.map(({ key, course }) => (
                  <th
                    key={key}
                    scope="col"
                    className="px-px pb-2 text-center align-bottom text-note leading-[1.2] font-normal text-ink-muted"
                  >
                    {courseHead(course)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week.start.getTime()} className={cn('h-8', nowClass(week))}>
                  <th
                    scope="row"
                    className={cn(headClass, 'rounded-s-xs ps-1.5 text-start whitespace-nowrap')}
                  >
                    {weekLabel(week)}
                  </th>
                  {lines.map(({ key, course }, line) => (
                    <td key={key} className="text-center">
                      <Cell cell={week.cells[line]!} course={course} target="h-11" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Legend midterms={semester.courses.some((course) => course.midterms.length > 0)} />
    </>
  )
}

function Cell({
  cell,
  course,
  target,
}: {
  cell: MapCell
  course: Course | null
  /** Height of the area to press; a mark is as wide as its column allows. */
  target: string
}) {
  if (cell.homework.length === 0 && cell.exams.length === 0) return null
  return (
    <span className="flex flex-wrap items-center justify-center">
      {course
        ? cell.homework.map((item) => (
            <HomeworkMark key={item.homework.id} item={item} course={course} target={target} />
          ))
        : null}
      {cell.exams.map((exam) => (
        <ExamMark key={exam.id} exam={exam} target={target} />
      ))}
    </span>
  )
}

const targetClass =
  'course-colors flex max-w-14 min-w-6 flex-1 items-center justify-center rounded-xs'

function HomeworkMark({
  item,
  course,
  target,
}: {
  item: MapHomework
  course: Course
  target: string
}) {
  const { homework, state } = item
  const label = [homework.title, formatDay(homework.dueDate), t.semester.states[state]].join(
    t.common.comma,
  )
  return (
    <a
      href={courseHref(course.id, { kind: 'homework', id: homework.id })}
      aria-label={label}
      title={label}
      {...courseColors(course.color)}
      className={cn(targetClass, target)}
    >
      <Mark state={state} />
    </a>
  )
}

function Mark({ state, neutral = false }: { state: MapHomework['state']; neutral?: boolean }) {
  if (state === 'late') {
    return (
      <span className="flex size-4.5 items-center justify-center rounded-full bg-error-border text-xs font-bold text-white dark:text-black">
        !
      </span>
    )
  }
  return (
    <span
      className={cn(
        'block rounded-full',
        state === 'done' ? 'size-3.5' : 'size-4 border-3',
        state === 'done'
          ? neutral
            ? 'bg-ink-faint'
            : 'bg-course'
          : neutral
            ? 'border-ink-faint'
            : 'border-course',
      )}
    />
  )
}

function ExamMark({ exam, target }: { exam: ExamNode; target: string }) {
  const day = Number(exam.date.slice(8))
  const label = [
    exam.kind === 'midterm' ? exam.name : t.semester.exam(exam.name),
    exam.label,
    formatDay(exam.date),
  ]
    .filter(Boolean)
    .join(t.common.comma)
  const href = examHref(exam)
  const props = {
    ...courseColors(exam.color),
    title: label,
    className: cn(targetClass, target),
  }
  const mark = (
    <span
      className={cn(
        'inline-flex h-6 min-w-7 items-center justify-center rounded-[6px] px-1 text-note font-bold',
        // A second attempt is only outlined.
        exam.moed === 'B'
          ? 'border-2 border-course text-course-deep'
          : exam.kind === 'midterm'
            ? 'bg-course-tint text-course-deep'
            : 'bg-course-hero text-white',
      )}
    >
      {day}
    </span>
  )
  if (href === null) {
    return (
      <span {...props} role="img" aria-label={label}>
        {mark}
      </span>
    )
  }
  return (
    <a href={href} aria-label={label} {...props}>
      {mark}
    </a>
  )
}

function Legend({ midterms }: { midterms: boolean }) {
  const item = (mark: ReactNode, text: string) => (
    <span className="flex items-center gap-2">
      <span aria-hidden="true">{mark}</span>
      {text}
    </span>
  )
  return (
    <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-muted">
      {item(<Mark state="done" neutral />, t.semester.legend.done)}
      {item(<Mark state="open" neutral />, t.semester.legend.open)}
      {item(<Mark state="late" neutral />, t.semester.legend.late)}
      {midterms
        ? item(<span className="block h-4.5 w-6 rounded-[5px] bg-line-strong/50" />, t.exam.midterm)
        : null}
      {item(<span className="block h-4.5 w-6 rounded-[5px] bg-ink-faint" />, t.exam.moed('A'))}
      {item(
        <span className="block h-4.5 w-6 rounded-[5px] border-2 border-ink-faint" />,
        t.exam.moed('B'),
      )}
    </p>
  )
}
