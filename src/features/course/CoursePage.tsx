import type { ReactNode } from 'react'
import type { Course, Semester } from '@/domain/model'
import { classRoom, courseProgress } from '@/domain/course'
import { collectExams } from '@/domain/examMode'
import { courseMeeting } from '@/domain/meetings'
import { daysBetween, daysUntil, formatClock } from '@/lib/dates'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { routeHref, type CourseFocus } from '@/lib/route'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { EmptyNote } from '@/components/ui/Section'
import { BackIcon } from '@/components/ui/icons'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { ClassesSection } from './ClassesSection'
import { DetailsSection } from './DetailsSection'
import { ExamsSection } from './ExamsSection'
import { HomeworkGradeSection } from './HomeworkGradeSection'
import { HomeworkSection } from './HomeworkSection'
import { RecordingsSection } from './RecordingsSection'

/** Everything about one course on one page, each thing edited where it stands. */
export function CoursePage({
  courseId,
  focus,
}: {
  courseId: string
  focus?: CourseFocus | undefined
}) {
  const semester = useSemester()
  const now = useNow()
  const { openAddHomework } = useAppDialogs()
  const course = semester?.courses.find((c) => c.id === courseId)

  if (!semester || !course) {
    return (
      <Page>
        <PageHeader title={t.course.notFound} />
        <EmptyNote>
          {fill(t.course.notFoundText, {
            see: (
              <a href={routeHref({ screen: 'courses' })} className="font-medium text-ink underline">
                {t.course.seeCourses}
              </a>
            ),
          })}
        </EmptyNote>
      </Page>
    )
  }

  return (
    <div {...courseColors(course.color)} className="course-colors">
      <div className="mx-auto w-full max-w-6xl lg:px-8 lg:pt-6">
        <header className="bg-course-hero px-5 pt-3 pb-5 text-white lg:rounded-overlay lg:px-6 lg:py-6">
          <a
            href={routeHref({ screen: 'courses' })}
            aria-label={t.course.backToCourses}
            className="-ms-3 flex size-11 items-center justify-center rounded-control hover:bg-white/15 lg:hidden"
          >
            <BackIcon />
          </a>
          <h1 className="text-display leading-tight font-bold text-balance">
            <bdi>{course.name}</bdi>
          </h1>
          <CourseStatus course={course} semester={semester} now={now} />
          <CourseProgress course={course} />
        </header>
      </div>
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-x-12 px-5 pt-5 pb-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:px-8">
        <div className="flex flex-col gap-7">
          <HomeworkSection
            key={`${course.id}-homework`}
            course={course}
            now={now}
            focusId={focus?.kind === 'homework' ? focus.id : undefined}
            onAdd={() => openAddHomework(course.id)}
          />
          <HomeworkGradeSection key={`${course.id}-homework-grade`} course={course} now={now} />
          <RecordingsSection
            key={`${course.id}-recordings`}
            course={course}
            focused={focus?.kind === 'recordings'}
          />
        </div>
        <div className="mt-7 flex flex-col gap-7 lg:mt-0">
          <ClassesSection key={`${course.id}-classes`} course={course} />
          <ExamsSection
            key={`${course.id}-exams`}
            course={course}
            focus={focus?.kind === 'exam' || focus?.kind === 'midterm' ? focus : undefined}
          />
          <DetailsSection key={`${course.id}-details`} course={course} />
        </div>
      </div>
    </div>
  )
}

/** Done out of all, for the homework and each group of recordings. */
function CourseProgress({ course }: { course: Course }) {
  const parts = courseProgress(course)
  if (parts.length === 0) return null
  return (
    <ul aria-label={t.course.progress} className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
      {parts.map(({ id, name, done, total }) => (
        <li key={id} className="w-32">
          <span className="flex justify-between gap-2">
            <bdi className="truncate">{name}</bdi>
            <span className="shrink-0 font-semibold">
              {done}/{total}
            </span>
          </span>
          <span aria-hidden="true" className="mt-1.5 block h-1 rounded-full bg-white/25">
            <span
              className="block h-full rounded-full bg-white"
              style={{ width: `${(done / total) * 100}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  )
}

/** "In class until 12:30, Ullmann 305. Exam in 46 days." */
function CourseStatus({
  course,
  semester,
  now,
}: {
  course: Course
  semester: Semester
  now: Date
}) {
  const parts: ReactNode[] = []
  const next = courseMeeting(semester, course.id, now)
  if (next) {
    const { meeting, live } = next
    const days = daysBetween(now, meeting.start)
    const time = formatClock(meeting.start)
    const { nextClass } = t.course
    const room = classRoom(course, meeting.slot)
    parts.push(
      <span key="class">
        {live
          ? t.course.inClassUntil(formatClock(meeting.end))
          : days === 0
            ? nextClass.today(time)
            : days === 1
              ? nextClass.tomorrow(time)
              : nextClass.on(t.dates.weekday(meeting.start.getDay()), time)}
        {room ? (
          <>
            {t.common.comma}
            <bdi>{room}</bdi>
          </>
        ) : null}
        .{' '}
      </span>,
    )
  }
  const exam = collectExams(semester).find(
    (node) => node.courseId === course.id && (daysUntil(node.date, now) ?? -1) >= 0,
  )
  const days = exam ? daysUntil(exam.date, now)! : null
  if (days !== null) {
    parts.push(
      <span key="exam">{t.exam.inDays(exam?.kind === 'midterm' ? 'midterm' : 'exam', days)}.</span>,
    )
  }
  return parts.length > 0 ? <p className="mt-2 text-white/90">{parts}</p> : null
}
