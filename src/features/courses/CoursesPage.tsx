import { useState } from 'react'
import type { Course, Semester } from '@/domain/model'
import { classRoom, courseProgress } from '@/domain/course'
import { isOverdue } from '@/domain/homework'
import { courseMeeting } from '@/domain/meetings'
import { unwatched, upcomingExams } from '@/domain/today'
import { daysBetween } from '@/lib/dates'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { courseHref, routeHref } from '@/lib/route'
import { useAppActions } from '@/hooks/session'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { ChartIcon, ChevronDownIcon, ChevronUpIcon, GearIcon } from '@/components/ui/icons'
import { GradesSection } from '@/features/grades/GradesSection'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { NoCourses } from './NoCourses'

const addClass =
  'flex min-h-13 items-center justify-center rounded-card border-2 border-dashed border-line-strong font-medium text-ink transition-colors hover:bg-inset'

export function CoursesPage() {
  const semester = useSemester()
  const now = useNow()
  const wide = useMediaQuery('(min-width: 1024px)')
  const { moveCourse } = useAppActions()
  const { openAddCourse, openSettings } = useAppDialogs()
  const [ordering, setOrdering] = useState(false)
  if (!semester) return null
  const { courses } = semester

  return (
    <Page>
      <PageHeader
        title={t.courses.title}
        corner={
          wide ? null : (
            <IconButton
              variant="ghost"
              aria-label={t.common.settings}
              className="-me-2.5"
              onClick={() => openSettings()}
            >
              <GearIcon width={22} height={22} />
            </IconButton>
          )
        }
      >
        {courses.length > 0 ? (
          <a
            href={routeHref({ screen: 'statistics' })}
            className="inline-flex min-h-11 items-center gap-2 rounded-control px-4 max-lg:-ms-4 text-body font-medium text-ink-muted transition-colors hover:bg-inset hover:text-ink"
          >
            <ChartIcon />
            {t.menu.statistics}
          </a>
        ) : null}
        {courses.length > 1 ? (
          <Button variant="ghost" aria-pressed={ordering} onClick={() => setOrdering((o) => !o)}>
            {ordering ? t.common.done : t.courses.changeOrder}
          </Button>
        ) : null}
      </PageHeader>
      {courses.length === 0 ? (
        <div className="mt-4">
          <NoCourses />
        </div>
      ) : null}
      <ul className="mt-4 grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {courses.map((course, i) => (
          <li key={course.id} className="flex items-center gap-1">
            <CourseCard course={course} semester={semester} now={now} />
            {ordering ? (
              <span className="flex flex-col">
                <IconButton
                  variant="ghost"
                  aria-label={t.courses.moveUp(course.name)}
                  disabled={i === 0}
                  onClick={() => moveCourse(course.id, -1)}
                >
                  <ChevronUpIcon width={20} height={20} />
                </IconButton>
                <IconButton
                  variant="ghost"
                  aria-label={t.courses.moveDown(course.name)}
                  disabled={i === courses.length - 1}
                  onClick={() => moveCourse(course.id, 1)}
                >
                  <ChevronDownIcon width={20} height={20} />
                </IconButton>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {courses.length > 0 ? (
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={openAddCourse} className={addClass}>
            {t.courses.add}
          </button>
          <a href={routeHref({ screen: 'import' })} className={addClass}>
            {t.common.import}
          </a>
        </div>
      ) : null}
      {courses.length > 0 ? (
        <div className="mt-8 max-w-xl">
          <GradesSection />
        </div>
      ) : null}
    </Page>
  )
}

function CourseCard({ course, semester, now }: { course: Course; semester: Semester; now: Date }) {
  const next = courseMeeting(semester, course.id, now)
  const exam = upcomingExams(semester, now).find((e) => e.exam.courseId === course.id)
  const open = course.homework.filter((hw) => !hw.completed)
  const late = open.filter((hw) => isOverdue(hw, now)).length
  const toWatch = unwatched(course)
  const work = [
    late > 0 ? t.courses.late(late) : '',
    open.length > late ? t.courses.toDo(open.length - late) : '',
    toWatch > 0 ? t.courses.toWatch(toWatch) : '',
  ].filter(Boolean)
  const progress = courseProgress(course)
  const days = next ? daysBetween(now, next.meeting.start) : 0
  const day =
    days === 0
      ? t.common.today
      : days === 1
        ? t.common.tomorrow
        : t.dates.weekday(next!.meeting.start.getDay())
  const room = next ? classRoom(course, next.meeting.slot) : ''

  return (
    <a
      href={courseHref(course.id)}
      {...courseColors(course.color)}
      className="course-colors flex h-full min-w-0 flex-1 flex-col gap-1 rounded-card bg-course-tint px-4 py-3.5 text-body text-course-deep transition-[filter] hover:brightness-97 dark:hover:brightness-110"
    >
      <span className="text-lg leading-snug font-semibold break-words">
        <bdi>{course.name}</bdi>
      </span>
      {next ? (
        <span>
          {next.live
            ? t.course.inClassUntil(next.meeting.slot.end)
            : `${day} ${next.meeting.slot.start}`}
          {room ? (
            <>
              {t.common.comma}
              <bdi>{room}</bdi>
            </>
          ) : null}
        </span>
      ) : null}
      {progress.length > 0 ? (
        <span className="flex flex-wrap gap-x-3 text-sm">
          {progress.map(({ id, name, done, total }) => (
            <span key={id}>
              <bdi>{name}</bdi> {done}/{total}
            </span>
          ))}
        </span>
      ) : null}
      <span className="mt-auto flex flex-wrap justify-between gap-x-3">
        <span className="font-semibold">{work.join(t.common.comma) || t.courses.nothingOpen}</span>
        {exam ? (
          <span className="shrink-0">
            {t.exam.inDays(exam.exam.kind === 'midterm' ? 'midterm' : 'exam', exam.days)}
          </span>
        ) : null}
      </span>
    </a>
  )
}
