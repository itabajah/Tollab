import {
  collectWeekEvents,
  gridForWeek,
  gridRowCount,
  hourLabels,
  layoutWeek,
  nowIndicator,
  ROWS_PER_HOUR,
  type PositionedSlot,
  type WeekEvent,
} from '@/domain/calendar'
import { classesHappen } from '@/domain/meetings'
import type { Semester } from '@/domain/model'
import { EmptyNote } from '@/components/ui/Section'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { isolate } from '@/lib/bidi'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { addDays, daysBetween, WEEKDAYS, weekRangeFor } from '@/lib/dates'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { courseHref, examHref } from '@/lib/route'

/** The semester with only the classes that take place in the week of this Sunday. */
function inWeek(semester: Semester, sunday: Date): Semester {
  const happens = WEEKDAYS.map((day) => classesHappen(semester, addDays(sunday, day)))
  return {
    ...semester,
    courses: semester.courses.map((course) => ({
      ...course,
      schedule: course.schedule.filter((slot) => happens[slot.day]),
    })),
  }
}

/** The longest word that fits across one day on a phone, and on the narrowest ones. */
const PHONE_WORD_MAX = 10
const SMALL_PHONE_WORD_MAX = 8

/** Whether a word would be broken in the middle. Latin letters are wider than Hebrew ones. */
const isLongWord = (word: string, max: number) =>
  word.length > (/[a-z]/i.test(word) ? max - 1 : max)

/** One week: classes by the hour, with exams and homework above their day. */
export function WeekGrid({
  semester: whole,
  now,
  weekOf,
  compact = false,
}: {
  semester: Semester
  now: Date
  /** Any date in the week to show. */
  weekOf: Date
  /** The small version beside today's list. */
  compact?: boolean
}) {
  const narrow = useMediaQuery('(max-width: 767.98px)')
  const tiny = useMediaQuery('(max-width: 359.98px)')
  const halfTooNarrow = useMediaQuery('(max-width: 1279.98px)') || compact
  const sunday = weekRangeFor(weekOf).start
  const semester = inWeek(whole, sunday)
  const base = gridForWeek(semester, weekOf)
  const allEvents = collectWeekEvents(semester, weekOf, base)
  const usedDays = new Set([
    ...semester.courses.flatMap((course) => course.schedule.map((slot) => slot.day)),
    ...allEvents.map((event) => event.day),
  ])
  // An empty weekend would only make the other days narrower.
  const days = base.visibleDays.filter((day) => day < 5 || usedDays.has(day))
  const cfg = { ...base, visibleDays: days.length > 0 ? days : base.visibleDays }

  const slots = layoutWeek(semester.courses, cfg)
  const isThisWeek = daysBetween(sunday, now) >= 0 && daysBetween(sunday, now) < 7
  const indicator = isThisWeek ? nowIndicator(now, cfg) : null
  const rows = gridRowCount(cfg)
  const hour = compact ? 40 : narrow ? 58 : 60
  // On a phone, a day with classes at the same time gets more room than the others.
  const shared = new Set(slots.filter((slot) => slot.laneCount > 1).map((slot) => slot.day))
  const columns = [
    narrow ? '1.5rem' : '3rem',
    ...cfg.visibleDays.map((day) => `minmax(0, ${narrow && shared.has(day) ? 1.15 : 1}fr)`),
  ].join(' ')

  return (
    <div className={cn(narrow && '-mx-2.5', compact && 'compact-week')}>
      <div className="grid pb-2" style={{ gridTemplateColumns: columns }}>
        <span />
        {/* Narrow: the number under the day for all of them, not just where it doesn't fit. */}
        {cfg.visibleDays.map((day) => {
          const isToday = isThisWeek && day === now.getDay()
          return (
            <div
              key={day}
              aria-current={isToday ? 'date' : undefined}
              className={cn(
                'text-center text-[min(0.875rem,4.4vw)] whitespace-pre-line',
                isToday ? 'font-bold text-ink' : 'text-ink-muted',
              )}
            >
              {`${t.dates.weekdayShort(day)}${narrow ? '\n' : ' '}${addDays(sunday, day).getDate()}`}
            </div>
          )
        })}
      </div>

      {allEvents.length > 0 ? (
        <div data-testid="due-row" className="grid pb-2" style={{ gridTemplateColumns: columns }}>
          <span />
          {cfg.visibleDays.map((day) => (
            <ul key={day} className="flex min-w-0 flex-col gap-1 px-0.5">
              {allEvents
                .filter((event) => event.day === day)
                .map((event) => (
                  <li key={`${event.kind}-${event.id}`}>
                    <EventChip event={event} narrow={narrow} />
                  </li>
                ))}
            </ul>
          ))}
        </div>
      ) : null}

      {compact && slots.length === 0 ? (
        <EmptyNote>{t.week.noClasses}</EmptyNote>
      ) : (
        <div
          className="relative grid"
          style={{
            gridTemplateColumns: columns,
            gridTemplateRows: `repeat(${rows}, ${hour / ROWS_PER_HOUR}px)`,
          }}
        >
          {hourLabels(cfg).map((label, i) => (
            <div
              key={label}
              className="border-t border-line pt-0.5 text-xs text-ink-muted"
              style={{ gridColumn: '1 / -1', gridRow: `${i * ROWS_PER_HOUR + 1} / span 12` }}
            >
              {narrow ? label.slice(0, 2) : label}
            </div>
          ))}
          {slots.map((slot) => (
            <ClassBlock
              key={`${slot.courseId}-${slot.day}-${slot.start}-${slot.lane}`}
              slot={slot}
              narrow={narrow}
              tiny={tiny}
              small={narrow || compact}
              upright={halfTooNarrow}
              // How many lines of text fit, after padding and the room.
              lines={Math.max(1, Math.floor(((slot.rowSpan / ROWS_PER_HOUR) * hour - 26) / 17))}
            />
          ))}
          {indicator ? (
            <div
              data-testid="now-line"
              className="pointer-events-none z-10 h-0 self-start border-t-2 border-now-line"
              style={{
                gridColumn: indicator.column + 2,
                gridRow: `1 / -1`,
                marginTop: indicator.rowFraction * rows * (hour / ROWS_PER_HOUR),
              }}
            />
          ) : null}
        </div>
      )}
    </div>
  )
}

function ClassBlock({
  slot,
  narrow,
  tiny,
  small,
  upright: uprightWhenShared,
  lines,
}: {
  slot: PositionedSlot
  narrow: boolean
  /** On one of the narrowest phones. */
  tiny: boolean
  small: boolean
  /** Whether a class that shares its hours is too narrow for whole words. */
  upright: boolean
  lines: number
}) {
  const type = slot.type === 'other' ? '' : t.classTypes[slot.type]
  const time = t.dates.range(slot.start, slot.end)
  const outlined = slot.type === 'tutorial'
  const width = 100 / slot.laneCount
  const shared = slot.laneCount > 1
  const longWord = slot.courseName
    .split(/\s+/)
    .some((word) => isLongWord(word, tiny ? SMALL_PHONE_WORD_MAX : PHONE_WORD_MAX))
  // Too narrow for whole words across, so the name runs along the block instead.
  const upright = shared ? uprightWhenShared : narrow && longWord && lines > 3
  return (
    <a
      href={courseHref(slot.courseId)}
      aria-label={[slot.courseName, type, t.dates.weekdayTime(slot.day, time), slot.location]
        .filter(Boolean)
        .join(t.common.comma)}
      title={[isolate(slot.courseName), type, time, isolate(slot.location)]
        .filter(Boolean)
        .join('\n')}
      className={cn(
        'course-colors m-px flex min-h-6 min-w-0 flex-col overflow-hidden rounded-[8px] border-2 text-start leading-tight text-course-deep hover:brightness-95 dark:hover:brightness-110',
        upright && 'items-center',
        narrow ? 'py-0.5 text-xs' : small ? 'px-1.5 py-0.5 text-note' : 'px-2 py-1 text-body',
        outlined ? 'border-course bg-surface' : 'border-course-tint bg-course-tint',
      )}
      style={{
        ...courseColors(slot.color).style,
        gridColumn: slot.column + 2,
        gridRow: `${slot.rowStart} / span ${slot.rowSpan}`,
        marginInlineStart: `${slot.lane * width}%`,
        width: `calc(${width}% - 2px)`,
      }}
    >
      <bdi
        className={cn(
          // Above the line that marks the time now.
          'relative z-20 font-semibold',
          upright
            ? 'max-h-full max-w-[3.3em] min-h-0 flex-1 overflow-hidden leading-[1.1] [writing-mode:vertical-rl]'
            : 'overflow-hidden break-words',
        )}
        style={
          upright
            ? undefined
            : { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines }
        }
      >
        {/* Its own background, so that line doesn't cross out the words. */}
        <span className={outlined ? 'bg-surface' : 'bg-course-tint'}>{slot.courseName}</span>
      </bdi>
      {slot.location && !(upright && shared) ? (
        <bdi className={cn('relative z-20 truncate', small ? 'text-xs' : 'text-sm')}>
          {slot.location}
        </bdi>
      ) : null}
    </a>
  )
}

function EventChip({ event, narrow }: { event: WeekEvent; narrow: boolean }) {
  const isExam = event.kind === 'exam'
  const done = event.kind === 'homework' && event.completed
  const className = cn(
    'course-colors flex items-center rounded-[6px] px-1.5 py-1 text-xs leading-tight font-medium break-words',
    narrow && 'min-h-11',
    isExam ? 'bg-course-hero text-white' : 'bg-inset text-ink',
    done && 'text-ink-muted line-through',
  )
  const textClass = 'line-clamp-2 min-w-0 flex-1 break-words'
  const text = isExam ? (
    <span className={textClass}>
      {fill(event.midtermId ? t.week.midterm : t.week.exam, {
        name: <bdi>{event.courseName}</bdi>,
      })}
    </span>
  ) : (
    // A Hebrew title starts on the right, like the class names below it.
    <span dir="auto" className={cn(textClass, 'text-start')}>
      {event.title}
    </span>
  )
  const title = isExam ? event.title : `${isolate(event.title)}\n${isolate(event.courseName)}`
  const props = { ...courseColors(event.color), className, title }
  const href =
    event.kind === 'homework'
      ? courseHref(event.courseId, { kind: 'homework', id: event.id })
      : examHref(event)
  if (href === null) return <span {...props}>{text}</span>
  return (
    <a href={href} {...props}>
      {text}
    </a>
  )
}
