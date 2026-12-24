import { useState, type ReactNode } from 'react'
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
import { daysBetween, formatDay } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { courseHref, routeHref, type Place } from '@/lib/route'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { useStyle } from '@/hooks/session'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { AssistantButton, AssistantNote } from '@/features/assistant/TodayLinks'
import { NoCourses } from '@/features/courses/NoCourses'
import { GradesSection } from '@/features/grades/GradesSection'
import { HomeworkRow } from '@/features/homework/HomeworkRow'
import { StudyToday } from '@/features/study/StudyToday'
import { ThemeButton } from '@/features/layout/ThemeButton'
import { WeekGrid } from '@/features/week/WeekGrid'
import { AddRow, EmptyNote, Rows, Section, TextButton } from '@/components/ui/Section'
import { GearIcon } from '@/components/ui/icons'
import { HeadlineBlock } from './HeadlineBlock'
import { ExamTile, WatchCountTile } from './Tiles'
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
  const tiles = useStyle() === 'tiles'
  if (!semester) return null

  const head = headline(semester, now)
  const todo = openHomework(semester)
  const week = semesterWeek(semester, now)
  const date = t.dates.long(now)

  // Inside the colored block, except between tiles, where it lies on the page.
  const onBlock = tiles ? 'hover:bg-line' : 'hover:bg-white/15'
  const top = wide ? null : (
    <div className={cn('mb-2 flex items-center justify-between gap-2', tiles && 'flex-wrap')}>
      <h1 className={tiles ? 'min-w-0 flex-1 basis-40 text-lg text-ink' : 'font-medium'}>
        {week ? t.today.dateAndWeek(date, week.number) : date}
      </h1>
      <div className="-my-2 -me-3 ms-auto flex">
        <AssistantButton className={onBlock} />
        <ThemeButton className={onBlock} />
        <button
          type="button"
          aria-label={t.common.settings}
          onClick={() => openSettings()}
          className={cn('flex size-11 items-center justify-center rounded-control', onBlock)}
        >
          <GearIcon width={22} height={22} />
        </button>
      </div>
    </div>
  )

  return (
    <div
      className={cn('mx-auto w-full pb-10 lg:px-8 lg:pt-6', tiles ? 'max-w-[84rem]' : 'max-w-6xl')}
    >
      {wide ? (
        <header className="mb-5 flex items-baseline gap-4">
          <h1 className="text-3xl font-bold text-ink">{date}</h1>
          {week ? (
            <span className="text-ink-muted">
              {week.of ? t.today.weekOf(week.number, week.of) : t.today.week(week.number)}
            </span>
          ) : null}
        </header>
      ) : null}
      {semester.courses.length === 0 ? (
        <>
          {top ? (
            <div className={cn('px-5 py-4', !tiles && 'bg-[var(--hero-plain)] text-white')}>
              {top}
            </div>
          ) : null}
          <div className="px-5 pt-6 lg:px-0">
            <NoCourses />
          </div>
        </>
      ) : tiles ? (
        <TilesToday semester={semester} head={head} now={now} todo={todo} top={top} />
      ) : (
        <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <HeadlineBlock head={head} now={now} todo={todo} top={top} />
            <div className="flex flex-col gap-6 px-5 pt-5 lg:px-0">
              <AssistantNote />
              <DayPlan semester={semester} head={head} now={now} todo={todo} />
            </div>
          </div>
          <div className="flex flex-col gap-6 px-5 pt-6 lg:px-0 lg:pt-0">
            {wide ? <ThisWeek semester={semester} now={now} /> : null}
            <ToWatch courses={semester.courses} />
            <GradesSection onlyWhenUsed />
          </div>
        </div>
      )}
    </div>
  )
}

/** The same parts as tiles: three columns on a computer, one below the other on a phone. */
function TilesToday({
  semester,
  head,
  now,
  todo,
  top,
}: {
  semester: Semester
  head: Headline
  now: Date
  todo: TodoItem[]
  /** The date and settings, on a phone. */
  top: ReactNode
}) {
  // While the block at the top counts down to an exam, a second count would repeat it.
  const next =
    head.kind === 'exam' ? undefined : upcomingExams(semester, now).find((e) => e.days > 0)
  const block = <HeadlineBlock head={head} now={now} todo={todo} />
  const plan = (
    <>
      <AssistantNote />
      <DayPlan semester={semester} head={head} now={now} todo={todo} />
    </>
  )
  if (top) {
    return (
      <div className="flex flex-col gap-3 px-3 pt-3">
        <div className="-mb-2 ps-2 pe-3">{top}</div>
        {block}
        <div className="flex flex-wrap gap-3 *:basis-28">
          {next ? <ExamTile next={next} /> : null}
          <WatchCountTile courses={semester.courses} />
        </div>
        {plan}
        <ToWatch courses={semester.courses} />
        <GradesSection onlyWhenUsed />
      </div>
    )
  }
  return (
    <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-4 xl:grid-cols-[minmax(0,12fr)_minmax(0,9fr)_minmax(0,5fr)]">
      <div className="flex flex-col gap-4">
        {block}
        <ThisWeek semester={semester} now={now} />
      </div>
      <div className="flex flex-col gap-4">{plan}</div>
      <div className="col-span-2 flex items-start gap-4 *:min-w-0 *:flex-1 xl:col-span-1 xl:flex-col xl:items-stretch xl:*:flex-none">
        {next ? <ExamTile next={next} /> : null}
        <ToWatch courses={semester.courses} className="tile-pink" />
        <GradesSection onlyWhenUsed />
      </div>
    </div>
  )
}

function ThisWeek({ semester, now }: { semester: Semester; now: Date }) {
  return (
    <Section
      title={t.today.thisWeek}
      action={<ScreenLink place="week">{t.today.openWeek}</ScreenLink>}
    >
      <WeekGrid semester={semester} now={now} weekOf={now} compact />
    </Section>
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
          <Section title={t.today.classesToday}>
            <MeetingList meetings={classes} />
          </Section>
        ) : null}
        <ExamList
          title={t.today.afterIt}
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
        <Section title={t.today.laterToday}>
          <MeetingList meetings={rest} {...(from ? { from } : {})} />
        </Section>
      ) : null}
      <StudyToday semester={semester} now={now} />
      <Todo items={todo} done={done} now={now} />
      <ExamList title={t.today.examsSoon} exams={exams.filter((e) => e.days <= EXAM_SOON_DAYS)} />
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
    <Section title={t.today.toDo} note={todoSummary(items, now)}>
      {items.length === 0 ? <EmptyNote>{t.today.noOpenHomework}</EmptyNote> : null}
      <Rows>{visible.map(row)}</Rows>
      {items.length > visible.length ? (
        <TextButton onClick={() => setAll(true)}>{t.today.showAll(items.length)}</TextButton>
      ) : null}
      <AddRow onClick={() => openAddHomework()}>{t.homework.add}</AddRow>
      {done.length > 0 ? (
        <TextButton aria-expanded={showDone} onClick={() => setShowDone((shown) => !shown)}>
          {showDone ? t.common.hideDone : t.common.showDone(done.length)}
        </TextButton>
      ) : null}
      {showDone && done.length > 0 ? (
        <ul aria-label={t.today.doneHomework} className="divide-y divide-line">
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
    <Section title={t.today.beforeExam}>
      {left > 0 ? <WatchLink course={course} label={t.common.toWatch(left)} /> : null}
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
    <Section title={title} action={<ScreenLink place="exams">{t.menu.examRoadmap}</ScreenLink>}>
      <ul>
        {exams.map(({ exam, days }, i) => {
          const before = i === 0 ? from : exams[i - 1]!.days
          const gap = before === undefined ? 0 : days - before
          const name = <bdi className="font-semibold break-words text-ink">{exam.name}</bdi>
          return (
            <li key={exam.id}>
              {gap > 0 ? (
                <p className="py-1 ps-6 text-sm text-ink-muted">{t.today.daysBetween(gap)}</p>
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
                <span className="shrink-0 text-body font-medium text-ink">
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
    <Section title={days === 1 ? t.common.tomorrow : t.dates.weekday(next.date.getDay())}>
      <MeetingList meetings={next.meetings} />
    </Section>
  )
}

function ToWatch({ courses, className }: { courses: Course[]; className?: string }) {
  const behind = courses.filter((course) => unwatched(course) > 0)
  if (behind.length === 0) return null
  return (
    <Section title={t.today.toWatch} {...(className ? { className } : {})}>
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
      className="watch-link group flex min-h-12 items-center gap-2.5 rounded-xs"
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
        <span className="text-sm text-ink-muted">{t.today.recordings(count)}</span>
      )}
    </a>
  )
}
