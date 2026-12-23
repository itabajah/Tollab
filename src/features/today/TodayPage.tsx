import { useState } from 'react'
import type { Course, Semester } from '@/domain/model'
import { laterToday, nextDayWithClasses } from '@/domain/meetings'
import { semesterPhase } from '@/domain/semesterPhase'
import { semesterWeek } from '@/domain/semesterMap'
import {
  doneHomework,
  headline,
  openHomework,
  todoSummary,
  unwatched,
  upcomingExams,
  type Headline,
  type TodoItem,
  type UpcomingExam,
} from '@/domain/today'
import { daysBetween, formatDay, formatDays, formatLongDay, WEEKDAY_NAMES } from '@/lib/dates'
import { courseColors } from '@/lib/courseColor'
import { courseHref, routeHref, type Place } from '@/lib/route'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useNow } from '@/hooks/useNow'
import { navigate } from '@/hooks/useRoute'
import { useSemester } from '@/hooks/useSemester'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { GradesSection } from '@/features/grades/GradesSection'
import { HomeworkRow } from '@/features/homework/HomeworkRow'
import { StudyToday } from '@/features/study/StudyToday'
import { ThemeButton } from '@/features/layout/ThemeButton'
import { WeekGrid } from '@/features/week/WeekGrid'
import { Button } from '@/components/ui/Button'
import { AddRow, EmptyNote, Rows, Section, TextButton } from '@/components/ui/Section'
import { GearIcon } from '@/components/ui/icons'
import { HeadlineBlock } from './HeadlineBlock'
import { MeetingList } from './MeetingCard'

/** How many rows of homework show before "Show all". */
const TODO_LIMIT = 8
/** Exams this close show on Today while classes are still on. */
const EXAM_SOON_DAYS = 14

export function TodayPage() {
  const semester = useSemester()
  const now = useNow()
  const wide = useMediaQuery('(min-width: 1024px)')
  const { openSettings } = useAppDialogs()
  if (!semester) return null

  const head = headline(semester, now)
  const todo = openHomework(semester)
  const week = semesterWeek(semester, now)
  const date = formatLongDay(now)

  const top = wide ? null : (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h1 className="font-medium">
        {date}
        {week ? `, week ${week.number}` : ''}
      </h1>
      <div className="-my-2 -me-3 flex">
        <ThemeButton className="hover:bg-white/15" />
        <button
          type="button"
          aria-label="Settings"
          onClick={() => openSettings()}
          className="flex size-11 items-center justify-center rounded-control hover:bg-white/15"
        >
          <GearIcon width={22} height={22} />
        </button>
      </div>
    </div>
  )

  return (
    <div className="mx-auto w-full max-w-6xl pb-10 lg:px-8 lg:pt-6">
      {wide ? (
        <header className="mb-5 flex items-baseline gap-4">
          <h1 className="text-3xl font-bold text-ink">{date}</h1>
          {week ? (
            <span className="text-ink-muted">
              Week {week.number}
              {week.of ? ` of ${week.of}` : ''}
            </span>
          ) : null}
        </header>
      ) : null}
      {semester.courses.length === 0 ? (
        <NoCourses top={top} />
      ) : (
        <div className="grid gap-x-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <HeadlineBlock head={head} now={now} todo={todo} top={top} />
            <div className="flex flex-col gap-6 px-5 pt-5 lg:px-0">
              <DayPlan semester={semester} head={head} now={now} todo={todo} />
            </div>
          </div>
          <div className="flex flex-col gap-6 px-5 pt-6 lg:px-0 lg:pt-0">
            {wide ? (
              <Section title="This week" action={<ScreenLink place="week">Open week</ScreenLink>}>
                <WeekGrid semester={semester} now={now} weekOf={now} compact />
              </Section>
            ) : null}
            <ToWatch courses={semester.courses} />
            <GradesSection onlyWhenUsed />
          </div>
        </div>
      )}
    </div>
  )
}

function ScreenLink({ place, children }: { place: Place; children: string }) {
  return (
    <a
      href={routeHref({ screen: place })}
      className="flex min-h-9 items-center text-sm font-medium text-ink underline underline-offset-[3px] hover:no-underline"
    >
      {children}
    </a>
  )
}

function NoCourses({ top }: { top: React.ReactNode }) {
  const { openAddCourse } = useAppDialogs()
  return (
    <>
      {top ? <div className="bg-[#23262d] px-5 py-4 text-white">{top}</div> : null}
      <div className="flex max-w-md flex-col gap-4 px-5 pt-6 lg:px-0">
        <h2 className="text-2xl font-bold text-ink">No courses yet</h2>
        <p className="text-ink-muted">
          Import your schedule from Cheesefork to get classes, rooms and exams at once, or add
          courses one by one.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => navigate({ screen: 'import' })}>
            Import from Cheesefork
          </Button>
          <Button onClick={openAddCourse}>Add a course</Button>
        </div>
      </div>
    </>
  )
}

function DayPlan({
  semester,
  head,
  now,
  todo,
}: {
  semester: Semester
  head: Headline
  now: Date
  todo: TodoItem[]
}) {
  const exams = upcomingExams(semester, now)
  const done = doneHomework(semester)

  if (head.kind === 'exam') {
    const course = semester.courses.find((c) => c.id === head.exam.courseId)
    const classes = laterToday(semester, now)
    const after = exams.slice(exams.findIndex((e) => e.exam.id === head.exam.id) + 1)
    // The final exams are still far off when a midterm is taken.
    const inClasses = semesterPhase(semester, now) === 'classes'
    return (
      <>
        {course ? <BeforeExam course={course} todo={todo} now={now} /> : null}
        <StudyToday semester={semester} now={now} />
        {classes.length > 0 ? (
          <Section title="Classes today">
            <MeetingList meetings={classes} />
          </Section>
        ) : null}
        <ExamList
          title="After it"
          from={head.days}
          exams={inClasses ? after.filter((e) => e.days <= EXAM_SOON_DAYS) : after}
        />
        <Todo items={todo.filter((item) => item.course.id !== course?.id)} done={done} now={now} />
        <NextDay semester={semester} now={now} />
      </>
    )
  }

  const later = laterToday(semester, now)
  // The block above already shows the next class.
  const rest = head.kind === 'nextClass' ? later.slice(1) : later
  const from = head.kind === 'class' || head.kind === 'nextClass' ? head.meeting.end : undefined
  return (
    <>
      {rest.length > 0 ? (
        <Section title="Later today">
          <MeetingList meetings={rest} {...(from ? { from } : {})} />
        </Section>
      ) : null}
      <StudyToday semester={semester} now={now} />
      <Todo items={todo} done={done} now={now} />
      <ExamList title="Exams soon" exams={exams.filter((e) => e.days <= EXAM_SOON_DAYS)} />
      <NextDay semester={semester} now={now} />
    </>
  )
}

function Todo({ items, done, now }: { items: TodoItem[]; done: TodoItem[]; now: Date }) {
  const { openAddHomework } = useAppDialogs()
  const [all, setAll] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const visible = all ? items : items.slice(0, TODO_LIMIT)
  const row = ({ course, homework }: TodoItem) => (
    <HomeworkRow
      key={`${course.id}-${homework.id}`}
      course={course}
      homework={homework}
      now={now}
      showCourse
    />
  )
  return (
    <Section title="To do" note={todoSummary(items, now)}>
      {items.length === 0 ? <EmptyNote>No open homework.</EmptyNote> : null}
      <Rows>{visible.map(row)}</Rows>
      {items.length > visible.length ? (
        <TextButton onClick={() => setAll(true)}>Show all {items.length}</TextButton>
      ) : null}
      <AddRow onClick={() => openAddHomework()}>Add homework</AddRow>
      {done.length > 0 ? (
        <TextButton aria-expanded={showDone} onClick={() => setShowDone((shown) => !shown)}>
          {showDone ? 'Hide done' : `Show ${done.length} done`}
        </TextButton>
      ) : null}
      {showDone && done.length > 0 ? (
        <ul aria-label="Done homework" className="divide-y divide-line">
          {done.map(row)}
        </ul>
      ) : null}
    </Section>
  )
}

function BeforeExam({ course, todo, now }: { course: Course; todo: TodoItem[]; now: Date }) {
  const mine = todo.filter((item) => item.course.id === course.id)
  const left = unwatched(course)
  if (mine.length === 0 && left === 0) return null
  return (
    <Section title="Before this exam">
      {left > 0 ? (
        <WatchLink
          course={course}
          label={left === 1 ? '1 recording to watch' : `${left} recordings to watch`}
        />
      ) : null}
      <Rows>
        {mine.map(({ homework }) => (
          <HomeworkRow key={homework.id} course={course} homework={homework} now={now} />
        ))}
      </Rows>
    </Section>
  )
}

function ExamList({
  title,
  exams,
  from,
}: {
  title: string
  exams: UpcomingExam[]
  /** Days until the exam before the first of these, to show the time between. */
  from?: number
}) {
  if (exams.length === 0) return null
  return (
    <Section title={title} action={<ScreenLink place="exams">Exam roadmap</ScreenLink>}>
      <ul>
        {exams.map(({ exam, days }, i) => {
          const before = i === 0 ? from : exams[i - 1]!.days
          const gap = before === undefined ? 0 : days - before
          const name = <bdi className="font-semibold break-words text-ink">{exam.name}</bdi>
          return (
            <li key={exam.id}>
              {gap > 0 ? (
                <p className="py-1 ps-6 text-sm text-ink-muted">{formatDays(gap)} between</p>
              ) : null}
              <div className="flex min-h-14 items-center gap-3">
                <span
                  aria-hidden="true"
                  {...courseColors(exam.color)}
                  className="course-colors size-3.5 shrink-0 rounded-full bg-course"
                />
                <span className="min-w-0 flex-1">
                  {exam.courseId ? (
                    <a href={courseHref(exam.courseId)} className="hover:underline">
                      {name}
                    </a>
                  ) : (
                    name
                  )}
                  <bdi className="block text-sm text-ink-muted">{exam.label}</bdi>
                </span>
                <span className="shrink-0 text-[15px] font-medium text-ink">
                  {formatDay(exam.date)}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function NextDay({ semester, now }: { semester: Semester; now: Date }) {
  const next = nextDayWithClasses(semester, now)
  if (!next) return null
  const days = daysBetween(now, next.date)
  return (
    <Section title={days === 1 ? 'Tomorrow' : WEEKDAY_NAMES[next.date.getDay()]!}>
      <MeetingList meetings={next.meetings} />
    </Section>
  )
}

function ToWatch({ courses }: { courses: Course[] }) {
  const behind = courses.filter((course) => unwatched(course) > 0)
  if (behind.length === 0) return null
  return (
    <Section title="To watch">
      <Rows>
        {behind.map((course) => (
          <li key={course.id}>
            <WatchLink course={course} label={course.name} count={unwatched(course)} />
          </li>
        ))}
      </Rows>
    </Section>
  )
}

function WatchLink({ course, label, count }: { course: Course; label: string; count?: number }) {
  return (
    <a
      href={courseHref(course.id, { kind: 'recordings' })}
      className="group flex min-h-12 items-center gap-2.5 rounded-xs"
    >
      <span
        aria-hidden="true"
        {...courseColors(course.color)}
        className="course-colors size-2.5 shrink-0 rounded-full bg-course"
      />
      <span className="min-w-0 flex-1 font-medium break-words text-ink group-hover:underline">
        <bdi>{label}</bdi>
      </span>
      {count === undefined ? null : (
        <span className="text-sm text-ink-muted">
          {count === 1 ? '1 recording' : `${count} recordings`}
        </span>
      )}
    </a>
  )
}
