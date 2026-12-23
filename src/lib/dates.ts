/**
 * Date helpers. All Tollab dates are LOCAL calendar dates in `YYYY-MM-DD`
 * ("ymd") — the Technion timezone is assumed to be the user's timezone,
 * matching the legacy app.
 */

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/

/** Parses a ymd string to a local-midnight Date; null when invalid. */
export function parseYmd(ymd: string): Date | null {
  const match = YMD.exec(ymd)
  if (!match) return null
  const [, y, m, d] = match
  const date = new Date(Number(y), Number(m) - 1, Number(d))
  // Reject rollovers like 2026-13-45.
  if (date.getMonth() !== Number(m) - 1 || date.getDate() !== Number(d)) return null
  return date
}

export function formatYmd(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${mm}-${dd}`
}

/** Minutes since midnight for an `HH:MM` string (no validation; see `hhmmSchema`). */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':')
  return Number(h) * 60 + Number(m)
}

function atMidnight(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** Whole calendar days from `a` to `b` (positive when b is later). */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((atMidnight(b) - atMidnight(a)) / 86_400_000)
}

/** Calendar days from today until the ymd date; negative if past; null if unset. */
export function daysUntil(ymd: string, today: Date): number | null {
  const target = parseYmd(ymd)
  if (!target) return null
  return daysBetween(today, target)
}

/** Converts `dd-MM-yyyy` (also `dd.MM.yyyy`, `dd/MM/yyyy`) to ymd; null if malformed or impossible. */
export function convertDdMmYyyy(value: string): string | null {
  const match = /^(\d{2})[-./](\d{2})[-./](\d{4})$/.exec(value)
  if (!match) return null
  const [, dd, mm, yyyy] = match
  const ymd = `${yyyy}-${mm}-${dd}`
  return parseYmd(ymd) !== null ? ymd : null // reject impossible dates like 31-02-2026
}

/** Parses an ICS timestamp (`YYYYMMDDTHHMMSS` or `YYYYMMDD`) as local time. */
export function parseIcsDate(value: string): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2}))?/.exec(value)
  if (!match) return null
  const [, y, m, d, hh, mi, ss] = match
  return new Date(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh ?? 0),
    Number(mi ?? 0),
    Number(ss ?? 0),
  )
}

/** The Sunday..Saturday week containing `date` (start at 00:00, end at 23:59:59.999). */
export function weekRangeFor(date: Date): { start: Date; end: Date } {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay())
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
  end.setHours(23, 59, 59, 999)
  return { start, end }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Feb 1" style short date for chips and roadmap nodes. */
export function formatShortDate(ymd: string): string {
  const date = parseYmd(ymd)
  if (!date) return ''
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** "Sun 7 Feb"; '' when there is no date. */
export function formatDay(ymd: string): string {
  const date = parseYmd(ymd)
  return date ? `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}` : ''
}

/** "Sunday 7 February" */
export function formatLongDay(date: Date): string {
  return `${WEEKDAY_NAMES[date.getDay()]} ${date.getDate()} ${MONTH_NAMES[date.getMonth()]}`
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/** "HH:MM" on the clock. */
export function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** "12 min", "1 h" or "2 h 10 min". Never negative. */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const mins = total % 60
  if (hours === 0) return `${mins} min`
  return mins === 0 ? `${hours} h` : `${hours} h ${mins} min`
}

/** "1 day" or "3 days". */
export const formatDays = (days: number) => (days === 1 ? '1 day' : `${days} days`)

export function todayYmd(now: Date): string {
  return formatYmd(now)
}

export function isYmdInWeek(ymd: string, now: Date): boolean {
  const date = parseYmd(ymd)
  if (!date) return false
  const { start, end } = weekRangeFor(now)
  return date >= start && date <= end
}
