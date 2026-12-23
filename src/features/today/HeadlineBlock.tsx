import type { ReactNode } from 'react'
import { classTypeName } from '@/domain/classType'
import { classRoom } from '@/domain/course'
import { headlineQuip, type Headline, type TodoItem } from '@/domain/today'
import { formatDay, formatDuration, formatLongDay, parseYmd } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { courseHref, routeHref } from '@/lib/route'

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
      const type = classTypeName(slot) || 'Class'
      const live = head.kind === 'class'
      return {
        color: course.color,
        line: (
          <>
            <bdi>{type}</bdi> {live ? `until ${slot.end}` : `at ${slot.start}`}
          </>
        ),
        title: course.name,
        href: courseHref(course.id),
        start: <bdi>{classRoom(course, slot)}</bdi>,
        end: live
          ? `${formatDuration(head.minutesLeft)} left`
          : `in ${formatDuration(head.minutes)}`,
        ...(live ? { elapsed: head.elapsed } : {}),
      }
    }
    case 'exam': {
      const { exam, days } = head
      const time = exam.start ? `, ${exam.start}` : ''
      return {
        color: exam.color,
        line: (
          <>
            {days === 0 ? 'Exam today' : 'Next exam'}
            {exam.label ? (
              <>
                , <bdi>{exam.label}</bdi>
              </>
            ) : null}
          </>
        ),
        title: exam.name,
        ...(exam.courseId ? { href: courseHref(exam.courseId) } : {}),
        start: `${formatDay(exam.date)}${time}`,
        end: days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days left`,
      }
    }
    case 'noMoreClasses':
      return { line: 'Classes', title: 'Done for today' }
    case 'noClassesToday':
      return { line: 'Classes', title: 'None today' }
    case 'noClassTimes':
      return {
        line: 'Classes',
        title: 'No class times yet',
        href: routeHref({ screen: 'courses' }),
        start: 'Open a course to add them',
      }
    case 'before': {
      const start = parseYmd(head.startDate)
      return {
        line: 'Classes start',
        title: start ? formatLongDay(start) : 'Not yet',
      }
    }
    case 'noMoreExams':
      return { line: 'Exam period', title: 'No more exams in your plan' }
    case 'over':
      return { line: 'This semester', title: 'Finished' }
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
  const quip = headlineQuip(head, now, todo)
  return (
    <div
      {...(color ? courseColors(color) : {})}
      className={cn(
        'relative overflow-hidden text-white lg:rounded-overlay',
        color ? 'course-colors bg-course-hero' : 'bg-[#23262d]',
      )}
    >
      {elapsed === undefined ? null : (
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
