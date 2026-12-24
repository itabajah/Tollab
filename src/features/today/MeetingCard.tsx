import { classTypeName } from '@/domain/classType'
import { classRoom } from '@/domain/course'
import type { Meeting } from '@/domain/meetings'
import { minutesBetween } from '@/domain/meetings'
import { formatClock, formatDuration } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { courseHref } from '@/lib/route'
import { useStyle } from '@/hooks/session'

const FREE_TIME_MIN_MINUTES = 45

/** A day's classes in order, with the free time between them. */
export function MeetingList({ meetings, from }: { meetings: Meeting[]; from?: Date }) {
  return (
    <ul className="flex flex-col gap-2 pt-1">
      {meetings.map((meeting, i) => {
        const before = i === 0 ? from : meetings[i - 1]!.end
        const free = before ? minutesBetween(before, meeting.start) : 0
        return (
          <li key={`${meeting.course.id}-${meeting.slot.id}`} className="flex flex-col gap-2">
            {before && free >= FREE_TIME_MIN_MINUTES ? (
              <p className="grid grid-cols-[3rem_minmax(0,1fr)] gap-3 text-sm text-ink-muted">
                <span>{formatClock(before)}</span>
                <span className="px-3.5">{t.today.free(formatDuration(free))}</span>
              </p>
            ) : null}
            <MeetingCard meeting={meeting} />
          </li>
        )
      })}
    </ul>
  )
}

function MeetingCard({ meeting }: { meeting: Meeting }) {
  const { course, slot } = meeting
  const type = classTypeName(slot)
  const room = classRoom(course, slot)
  const tiles = useStyle() === 'tiles'
  const outlined = slot.type === 'tutorial'
  const colors = outlined ? 'border-course bg-surface' : 'border-course-tint bg-course-tint'
  return (
    <a
      href={courseHref(course.id)}
      {...courseColors(course.color)}
      className={cn(
        'course-colors grid grid-cols-[3rem_minmax(0,1fr)] gap-3 rounded-control',
        // The whole row is one tile, with the hours inside it.
        tiles && `border-2 ps-3 ${colors}`,
      )}
    >
      <span className="pt-2">
        <span className="block text-body font-semibold text-ink">{slot.start}</span>
        <span className="block text-note text-ink-muted">{slot.end}</span>
      </span>
      <span
        className={cn(
          'flex flex-col gap-0.5 px-3 py-2 text-course-deep',
          !tiles && `rounded-control border-2 ${colors}`,
        )}
      >
        <span className="font-semibold break-words">
          <bdi>{course.name}</bdi>
        </span>
        {type || room ? (
          <span className="flex flex-wrap justify-between gap-x-2 text-sm">
            <bdi>{type}</bdi>
            <bdi className="font-semibold">{room}</bdi>
          </span>
        ) : null}
      </span>
    </a>
  )
}
