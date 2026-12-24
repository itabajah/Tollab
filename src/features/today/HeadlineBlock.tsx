import type { ReactNode } from 'react'
import { classTypeName } from '@/domain/classType'
import { classRoom } from '@/domain/course'
import { headlineQuip, type Headline, type TodoItem } from '@/domain/today'
import { formatDay, formatDuration, parseYmd } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { courseHref, routeHref } from '@/lib/route'
import { useStyle } from '@/hooks/session'
import { TimeRing } from './Tiles'

interface Facts {
  /** The course it is about; without one the block is black. */
  color?: string
  line: ReactNode
  title: string
  href?: string
  start?: ReactNode
  end?: string
  /** 0..1, how much of the class has passed. */
  elapsed?: number
}

function facts(head: Headline): Facts {
  switch (head.kind) {
    case 'class':
    case 'nextClass': {
      const { course, slot } = head.meeting
      const type = classTypeName(slot) || t.today.class
      const live = head.kind === 'class'
      return {
        color: course.color,
        line: fill(live ? t.today.classUntil(slot.end) : t.today.classAt(slot.start), {
          type: <bdi>{type}</bdi>,
        }),
        title: course.name,
        href: courseHref(course.id),
        start: <bdi>{classRoom(course, slot)}</bdi>,
        end: live
          ? t.today.timeLeft(formatDuration(head.minutesLeft))
          : t.today.timeUntil(formatDuration(head.minutes)),
        ...(live ? { elapsed: head.elapsed } : {}),
      }
    }
    case 'exam': {
      const { exam, days } = head
      return {
        color: exam.color,
        line: (
          <>
            {days === 0 ? t.today.examToday : t.today.nextExam}
            {exam.label ? (
              <>
                {t.common.comma}
                <bdi>{exam.label}</bdi>
              </>
            ) : null}
          </>
        ),
        title: exam.name,
        ...(exam.courseId ? { href: courseHref(exam.courseId) } : {}),
        start: [formatDay(exam.date), exam.start].filter(Boolean).join(t.common.comma),
        end: days === 0 ? t.common.today : days === 1 ? t.common.tomorrow : t.today.daysLeft(days),
      }
    }
    case 'noMoreClasses':
      return { line: t.today.classes, title: t.today.doneForToday }
    case 'noClassesToday':
      return { line: t.today.classes, title: t.today.noneToday }
    case 'noClassTimes':
      return {
        line: t.today.classes,
        title: t.today.noClassTimes,
        href: routeHref({ screen: 'courses' }),
        start: t.today.openCourse,
      }
    case 'before': {
      const start = parseYmd(head.startDate)
      return {
        line: t.today.classesStart,
        title: start ? t.dates.long(start) : t.today.notYet,
      }
    }
    case 'noMoreExams':
      return { line: t.today.examPeriod, title: t.today.noMoreExams }
    case 'over':
      return { line: t.today.thisSemester, title: t.today.finished }
  }
}

/** Says what is happening now, in the color of the course it is about. */
export function HeadlineBlock({
  head,
  now,
  todo,
  top,
}: {
  head: Headline
  now: Date
  todo: readonly TodoItem[]
  /** The date and settings, which sit inside the block on a phone. */
  top?: ReactNode
}) {
  const { color, line, title, href, start, end, elapsed } = facts(head)
  const tiles = useStyle() === 'tiles'
  const quip = headlineQuip(head, now, todo)
  return (
    <div
      {...(color ? courseColors(color) : {})}
      className={cn(
        'today-hero relative overflow-hidden text-white lg:rounded-overlay',
        color ? 'course-colors bg-course-hero' : 'bg-[var(--hero-plain)]',
      )}
    >
      {elapsed === undefined || tiles ? null : (
        <div
          data-testid="elapsed"
          aria-hidden="true"
          className="absolute inset-y-0 start-0 bg-black/25 transition-[width] duration-1000 ease-standard"
          style={{ width: `${Math.round(elapsed * 100)}%` }}
        />
      )}
      <div className="relative flex flex-col gap-1.5 px-5 pt-4 pb-5 lg:px-6 lg:py-6">
        {top}
        {/* A new key when the subject changes, so the next class settles in. */}
        <div key={`${head.kind} ${title}`} className="settle-in flex flex-col gap-1.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1.5">
              <p className="text-body font-medium">{line}</p>
              <p className="text-display leading-tight font-bold text-balance">
                {href ? (
                  <a href={href} className="rounded-xs hover:underline">
                    <bdi>{title}</bdi>
                  </a>
                ) : (
                  <bdi>{title}</bdi>
                )}
              </p>
            </div>
            {tiles && head.kind === 'class' ? (
              <TimeRing elapsed={head.elapsed} minutesLeft={head.minutesLeft} />
            ) : null}
          </div>
          {start || end ? (
            <p className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-xl font-semibold">{start}</span>
              <span className="shrink-0 font-medium">{end}</span>
            </p>
          ) : null}
          {quip ? (
            <p className="mt-1 text-body text-white/90">
              <bdi>{quip}</bdi>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}
