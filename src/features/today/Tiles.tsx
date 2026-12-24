import type { Course } from '@/domain/model'
import { unwatched, type UpcomingExam } from '@/domain/today'
import { PlayIcon } from '@/components/ui/icons'
import { t } from '@/lib/i18n'
import { routeHref } from '@/lib/route'

/** The days to the next exam as one big number. Of the tiles style only. */
export function ExamTile({ next }: { next: UpcomingExam }) {
  const { exam, days } = next
  return (
    <a
      href={routeHref({ screen: 'exams' })}
      className="tile-apricot flex min-w-0 flex-1 flex-col justify-between gap-2 rounded-overlay px-5 py-4 text-ink xl:min-h-52 xl:flex-none"
    >
      <span className="font-medium">{t.today.nextExamIn}</span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-5xl leading-none font-semibold xl:text-7xl">{days}</span>
        <span>{t.today.dayUnit(days)}</span>
      </span>
      <bdi className="text-body break-words">{exam.name}</bdi>
    </a>
  )
}

/** How many recordings are waiting, on a phone. The courses say how many each has. */
export function WatchCountTile({ courses }: { courses: Course[] }) {
  const count = courses.reduce((sum, course) => sum + unwatched(course), 0)
  if (count === 0) return null
  return (
    <a
      href={routeHref({ screen: 'courses' })}
      className="tile-pink flex min-w-0 flex-1 flex-col justify-between gap-2 rounded-overlay px-5 py-4 text-ink"
    >
      <span className="flex items-center justify-between gap-2 font-medium">
        {t.today.toWatch}
        <PlayIcon />
      </span>
      <span className="text-5xl leading-none font-semibold">{count}</span>
      <span className="text-body">{t.today.recordingUnit(count)}</span>
    </a>
  )
}

/** A ring that fills as the class passes, with the time left inside: "1:20". */
export function TimeRing({ elapsed, minutesLeft }: { elapsed: number; minutesLeft: number }) {
  const left = 1 - elapsed
  return (
    <span data-testid="elapsed" aria-hidden="true" className="relative size-24 shrink-0 lg:size-28">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90 rtl:-scale-x-100 rtl:rotate-90">
        <circle cx="50" cy="50" r="42" fill="none" stroke="#ffffff26" strokeWidth="12" />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          stroke="#ffb36b"
          strokeWidth="12"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray={`${left} 1`}
          className="transition-[stroke-dasharray] duration-1000 ease-standard"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xl font-semibold">
        {Math.floor(minutesLeft / 60)}:{String(minutesLeft % 60).padStart(2, '0')}
      </span>
    </span>
  )
}
