import { formatYmd, hhmmToMinutes, parseYmd } from '@/lib/dates'

/**
 * Writes an iCalendar (RFC 5545) file that phone calendars can open. UIDs come
 * from stable ids, so opening a newer export updates events where the calendar
 * app supports it.
 */

/** A class that repeats every week between two dates, both inclusive. */
export interface WeeklyEvent {
  uid: string
  title: string
  location: string
  description: string
  /** 0 = Sunday. */
  day: number
  start: string
  end: string
  from: string
  until: string
  daysOff: readonly string[]
}

/** A single exam, midterm or homework deadline; all day when times are ''. */
export interface DatedEvent {
  uid: string
  title: string
  description: string
  date: string
  start: string
  end: string
}

export interface CalendarExport {
  name: string
  weekly: readonly WeeklyEvent[]
  dated: readonly DatedEvent[]
}

const TZID = 'Asia/Jerusalem'
const MAX_LINE_BYTES = 75

/** Israel: summer time from the Friday before the last Sunday of March to the last Sunday of October. */
const TIMEZONE_LINES = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZID}`,
  'BEGIN:DAYLIGHT',
  'DTSTART:20130329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=FR;BYMONTHDAY=23,24,25,26,27,28,29',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0300',
  'TZNAME:IDT',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'DTSTART:20131027T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'TZOFFSETFROM:+0300',
  'TZOFFSETTO:+0200',
  'TZNAME:IST',
  'END:STANDARD',
  'END:VTIMEZONE',
]

function escapeText(value: string): string {
  return value.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\n|\r/g, '\\n')
}

/** Folds a line at 75 UTF-8 bytes, between characters. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  let out = ''
  let bytes = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    if (bytes + size > MAX_LINE_BYTES) {
      out += '\r\n '
      bytes = 1
    }
    out += char
    bytes += size
  }
  return out
}

const compact = (ymd: string) => ymd.replace(/-/g, '')
const localTime = (ymd: string, hhmm: string) => `${compact(ymd)}T${hhmm.replace(':', '')}00`
const utcStamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '')

function addDays(ymd: string, count: number): string {
  const date = parseYmd(ymd)
  if (!date) return ymd
  return formatYmd(new Date(date.getFullYear(), date.getMonth(), date.getDate() + count))
}

function timedLines(date: string, start: string, end: string): string[] {
  const endDate = hhmmToMinutes(end) <= hhmmToMinutes(start) ? addDays(date, 1) : date
  return [
    `DTSTART;TZID=${TZID}:${localTime(date, start)}`,
    `DTEND;TZID=${TZID}:${localTime(endDate, end)}`,
  ]
}

/** An id from a file someone else made can hold line breaks, which would start new lines here. */
const cleanUid = (uid: string) => uid.replace(/\p{Cc}/gu, '')

function event(uid: string, stamp: string, lines: string[]): string[] {
  return ['BEGIN:VEVENT', `UID:${cleanUid(uid)}@tollab`, `DTSTAMP:${stamp}`, ...lines, 'END:VEVENT']
}

function textLines(item: { title: string; location?: string; description: string }): string[] {
  const lines = [`SUMMARY:${escapeText(item.title)}`]
  if (item.location) lines.push(`LOCATION:${escapeText(item.location)}`)
  if (item.description) lines.push(`DESCRIPTION:${escapeText(item.description)}`)
  return lines
}

function weeklyLines(item: WeeklyEvent, stamp: string): string[] {
  const from = parseYmd(item.from)
  if (!from || !parseYmd(item.until)) return []
  const first = addDays(item.from, (item.day - from.getDay() + 7) % 7)
  if (first > item.until) return []

  const skipped = item.daysOff
    .filter((d) => d >= first && d <= item.until && parseYmd(d)?.getDay() === item.day)
    .map((d) => `EXDATE;TZID=${TZID}:${localTime(d, item.start)}`)
  return event(item.uid, stamp, [
    ...timedLines(first, item.start, item.end),
    // UNTIL has to be in UTC. 20:59 UTC is 22:59 or 23:59 in Israel, after any class starts.
    `RRULE:FREQ=WEEKLY;UNTIL=${compact(item.until)}T205959Z`,
    ...skipped,
    ...textLines(item),
  ])
}

function datedLines(item: DatedEvent, stamp: string): string[] {
  if (!parseYmd(item.date)) return []
  const when =
    item.start && item.end
      ? timedLines(item.date, item.start, item.end)
      : [
          `DTSTART;VALUE=DATE:${compact(item.date)}`,
          `DTEND;VALUE=DATE:${compact(addDays(item.date, 1))}`,
          'TRANSP:TRANSPARENT',
        ]
  return event(item.uid, stamp, [...when, ...textLines(item)])
}

export function buildCalendarIcs(calendar: CalendarExport, now: Date): string {
  const stamp = utcStamp(now)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tollab//Calendar export//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeText(calendar.name)}`,
    ...TIMEZONE_LINES,
    ...calendar.weekly.flatMap((item) => weeklyLines(item, stamp)),
    ...calendar.dated.flatMap((item) => datedLines(item, stamp)),
    'END:VCALENDAR',
  ]
  return lines.map((line) => `${fold(line)}\r\n`).join('')
}
