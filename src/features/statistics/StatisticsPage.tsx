import type { ReactNode } from 'react'
import { examTitle } from '@/domain/examMode'
import { gradeSummary } from '@/domain/grades'
import type { Course } from '@/domain/model'
import { semesterLabel, sortSemesters } from '@/domain/semester'
import {
  gradePulls,
  homeworkCounts,
  recordingCounts,
  semesterAverages,
  studyHours,
  weeksAhead,
  type CourseCount,
  type WeekLoad,
} from '@/domain/statistics'
import { useAppState } from '@/hooks/session'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { Meter } from '@/components/ui/Meter'
import { EmptyNote, Section } from '@/components/ui/Section'
import { BackIcon } from '@/components/ui/icons'
import { GroupProgress } from '@/features/course/GroupProgress'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { hoursText } from '@/features/study/useStudyActions'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { formatYmd } from '@/lib/dates'
import { t } from '@/lib/i18n'
import { courseHref, examHref, routeHref } from '@/lib/route'

const oneDigit = (value: number) => String(Number(value.toFixed(1)))

/** The state of the semester in numbers. A part shows once there is something in it. */
export function StatisticsPage() {
  const semester = useSemester()
  const now = useNow()
  const grades = useGrades()
  if (!semester) return null

  const { courses } = semester
  const withRules = courses.filter((course) => course.homeworkGroups.length > 0)
  const homework = homeworkCounts(courses, now)
  const recordings = recordingCounts(courses)
  const weeks = weeksAhead(semester, now)
  const study = studyHours(semester, formatYmd(now))
  const parts = [
    grades.average === null ? null : (
      <Grades key="grades" grades={grades} average={grades.average} />
    ),
    withRules.length > 0 ? <HomeworkGrades key="magen" courses={withRules} now={now} /> : null,
    weeks.length > 0 ? <Weeks key="weeks" weeks={weeks} /> : null,
    homework.length > 0 ? (
      <Counts
        key="homework"
        title={t.homework.title}
        counts={homework}
        note={({ late }) =>
          late > 0 ? <span className="text-error-text">{t.courses.late(late)}</span> : null
        }
      />
    ) : null,
    recordings.length > 0 ? (
      <Counts
        key="recordings"
        title={t.recordings.title}
        counts={recordings}
        note={({ done, total }) => (total > done ? t.recordings.toWatch(total - done) : null)}
      />
    ) : null,
    study.length > 0 ? <Study key="study" hours={study} /> : null,
  ].filter(Boolean)

  return (
    <Page>
      <a
        href={routeHref({ screen: 'courses' })}
        aria-label={t.course.backToCourses}
        className="-ms-3 -mt-3 flex size-11 items-center justify-center rounded-control text-ink hover:bg-inset"
      >
        <BackIcon />
      </a>
      <PageHeader title={t.menu.statistics} />
      {parts.length === 0 ? (
        <EmptyNote>{t.statistics.empty}</EmptyNote>
      ) : (
        <div className="mt-4 gap-x-12 lg:columns-2 [&>*]:mb-8 [&>*]:break-inside-avoid">
          {parts}
        </div>
      )}
    </Page>
  )
}

/** A name with its value at the other end, over a bar. */
function StatRow({
  name,
  href,
  color,
  value,
  note,
  bar,
}: {
  name: string
  href?: string | null | undefined
  /** Of the course, when the row is about one. */
  color?: string | undefined
  value: ReactNode
  note?: ReactNode
  bar?: { value: number; max: number }
}) {
  return (
    <li
      {...(color === undefined ? {} : courseColors(color))}
      className={cn('py-2 text-body', color !== undefined && 'course-colors')}
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-4">
        {href ? (
          <a href={href} className="min-w-0 break-words text-ink hover:underline">
            <bdi>{name}</bdi>
          </a>
        ) : (
          <bdi className="min-w-0 break-words text-ink">{name}</bdi>
        )}
        <span className="font-medium text-ink">{value}</span>
      </span>
      {bar ? (
        <span className="mt-1.5 block">
          <Meter {...bar} inCourseColor={color !== undefined} />
        </span>
      ) : null}
      {note ? <span className="mt-1 block text-sm text-ink-muted">{note}</span> : null}
    </li>
  )
}

function useGrades() {
  const semesters = useAppState((s) => s.data.semesters)
  const { target, priorPoints, priorAverage } = useAppState((s) => s.data.gradeGoal)
  const courses = [...sortSemesters(semesters)].reverse().flatMap((s) => s.courses)
  const prior = { points: priorPoints, average: priorAverage }
  return { semesters, target, courses, prior, ...gradeSummary(courses, prior) }
}

function Grades({
  grades: { semesters, target, courses, prior, countedPoints },
  average,
}: {
  grades: ReturnType<typeof useGrades>
  average: number
}) {
  const bySemester = semesterAverages(semesters)
  const pulls = gradePulls(courses, prior)
  // Compared as it is shown: 84.96 reads as 85.
  const gap = target === null ? null : target - Number(oneDigit(average))
  return (
    <Section title={t.grades.average}>
      <p className="text-xl leading-tight font-bold text-ink">
        {t.grades.averageFrom(oneDigit(average), t.grades.points(Number(countedPoints.toFixed(2))))}
      </p>
      {gap === null || target === null ? null : (
        <p className="mt-1 text-body text-ink">
          {gap > 0
            ? t.statistics.belowTarget(oneDigit(gap), target)
            : t.statistics.targetMet(target)}
        </p>
      )}
      {bySemester.length > 1 ? (
        <>
          <h3 className="mt-4 font-semibold text-ink">{t.statistics.bySemester}</h3>
          <ul>
            {bySemester.map(({ semester, average }) => (
              <StatRow
                key={semester.id}
                name={semesterLabel(semester.name)}
                value={oneDigit(average)}
                bar={{ value: average, max: 100 }}
              />
            ))}
          </ul>
        </>
      ) : null}
      {pulls.length > 0 ? (
        <>
          <h3 className="mt-4 font-semibold text-ink">{t.statistics.pulls}</h3>
          <p className="text-sm text-ink-muted">{t.statistics.pullsHelp}</p>
          <ul>
            {pulls.map(({ course, effect }, i) => (
              <StatRow
                key={`${course.id} ${i}`}
                name={course.name}
                color={course.color}
                value={
                  <bdi dir="ltr">
                    {effect > 0 ? '+' : '−'}
                    {oneDigit(Math.abs(effect))}
                  </bdi>
                }
              />
            ))}
          </ul>
        </>
      ) : null}
    </Section>
  )
}

function HomeworkGrades({ courses, now }: { courses: Course[]; now: Date }) {
  return (
    <Section title={t.magen.title}>
      <ul className="flex flex-col gap-4 pt-1">
        {courses.map((course) => (
          <li key={course.id} {...courseColors(course.color)} className="course-colors">
            <a
              href={courseHref(course.id)}
              className="block rounded-card bg-course-tint px-3 py-1.5 font-semibold break-words text-course-deep hover:underline"
            >
              <bdi>{course.name}</bdi>
            </a>
            <ul className="divide-y divide-line">
              {course.homeworkGroups.map((group) => (
                <li key={group.id} className="py-3">
                  <GroupProgress course={course} group={group} now={now} />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function Weeks({ weeks }: { weeks: WeekLoad[] }) {
  const most = Math.max(...weeks.map((week) => week.homework))
  return (
    <Section title={t.statistics.ahead}>
      <p className="text-sm text-ink-muted">{t.statistics.aheadHelp}</p>
      <ul>
        {weeks.map(({ start, end, isNow, homework, exams, busiest }) => (
          <StatRow
            key={formatYmd(start)}
            name={
              isNow
                ? t.statistics.thisWeek
                : t.dates.range(t.dates.short(start), t.dates.short(end))
            }
            value={
              homework + exams > 0 ? (
                [
                  homework > 0 ? t.statistics.toHandIn(homework) : '',
                  exams > 0 ? t.statistics.exams(exams) : '',
                ]
                  .filter(Boolean)
                  .join(t.common.comma)
              ) : (
                <span className="font-normal text-ink-muted">{t.statistics.free}</span>
              )
            }
            note={busiest ? t.statistics.busiest : null}
            // It counts homework. An empty one beside "2 exams" would look like a free week.
            {...(homework > 0 ? { bar: { value: homework, max: most } } : {})}
          />
        ))}
      </ul>
    </Section>
  )
}

function Counts({
  title,
  counts,
  note,
}: {
  title: string
  counts: CourseCount[]
  note: (count: CourseCount) => ReactNode
}) {
  return (
    <Section title={title}>
      <ul>
        {counts.map((count) => (
          <StatRow
            key={count.course.id}
            name={count.course.name}
            href={courseHref(count.course.id)}
            color={count.course.color}
            value={t.statistics.of(String(count.done), String(count.total))}
            note={note(count)}
            bar={{ value: count.done, max: count.total }}
          />
        ))}
      </ul>
    </Section>
  )
}

function Study({ hours }: { hours: ReturnType<typeof studyHours> }) {
  return (
    <Section title={t.statistics.study}>
      <ul>
        {hours.map(({ exam, done, planned }) => (
          <StatRow
            key={exam.id}
            name={examTitle(exam)}
            href={examHref(exam)}
            color={exam.color}
            value={t.statistics.of(done > 0 ? hoursText(done) : '0', hoursText(planned))}
            bar={{ value: done, max: planned }}
          />
        ))}
      </ul>
    </Section>
  )
}
