/**
 * Reads the calendar file Moodle exports (Calendar, Export calendar). Its
 * format, from Moodle's calendar/export_execute.php: UID is the event's number,
 * which stays the same when the deadline moves, CATEGORIES the course's short
 * name, times are in UTC, and what an event is can only be told from its name.
 */

import { t } from '@/lib/i18n'
import { collectEvents, isMoodleCalendar, unfoldIcsLines } from './ics'
import { ImportReadError } from './readImport'

export interface MoodleEvent {
  id: string
  title: string
  /** The course's short name in Moodle, '' for events outside a course. */
  category: string
  dueDate: string
  dueTime: string
  notes: string
  /** False when its name doesn't say it is due, as with a meeting or a recording. */
  isDeadline: boolean
}

export interface MoodleCalendar {
  events: MoodleEvent[]
  /** How many events only say when something opens; those are left out. */
  openings: number
  /** How many belong to a series of meetings; also left out. */
  meetings: number
}

/** A meeting this often in one course is a series, not work to hand in. */
const SERIES = 3

// Moodle saves the name in the language of whoever made the activity. These are
// the forms on the Technion's Moodle and Moodle's own English ones. "נסגרת" is
// not among them: there it ends polls, while a quiz has a "תאריך הגשה".
const OPENS = /\s+(?:opens|נפתחת?)$|^נפתחת?\s+ב[-\s]/i
const DUE = [
  /\s+(?:is due|closes|\(due date\))$/i,
  /^יש להגיש את\s+/,
  /^(?:מועד|תאריך) הגשה(?:\s*[-–:]\s*|\s+)(?:של\s+)?/,
]

/** "יש להגיש את 'גיליון 9'" is called גיליון 9. */
function titleOf(summary: string): string {
  const rest = DUE.reduce((title, pattern) => title.replace(pattern, ''), summary)
  const title = /^(['"׳״‘“])(.+)['"׳״’”]$/.exec(rest)?.[2]?.trim() ?? rest
  // "תאריך הגשה 5" says more than "5".
  return /\p{L}/u.test(title) ? title : summary
}

const ISRAEL = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/**
 * "20270107T215900Z" as '2027-01-07 23:59', on the Technion's clock wherever the
 * browser is, as class times are. Without the Z the time is already local.
 */
function parseTime(value: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z?))?/.exec(value)
  if (!match) return null
  const [, y, m, d, hh = '00', mm = '00', utc] = match
  if (!utc) return `${y}-${m}-${d} ${hh}:${mm}`
  const moment = new Date(`${y}-${m}-${d}T${hh}:${mm}:00Z`)
  if (Number.isNaN(moment.getTime())) return null
  const parts = Object.fromEntries(ISRAEL.formatToParts(moment).map((p) => [p.type, p.value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

export function readMoodleCalendar(text: string): MoodleCalendar {
  if (!text.includes('BEGIN:VCALENDAR')) throw new ImportReadError(t.import.errors.notCalendar)
  if (!isMoodleCalendar(text)) {
    throw new ImportReadError(t.import.errors.notMoodle)
  }
  const events = new Map<string, MoodleEvent>()
  const series = new Map<string, string[]>()
  let openings = 0
  for (const event of collectEvents(unfoldIcsLines(text)).events) {
    const summary = event.summary.replace(/\s+/g, ' ').trim()
    const start = parseTime(event.dtstart)
    if (!summary || !event.uid || !start) continue
    if (OPENS.test(summary)) {
      openings++
      continue
    }
    const end = parseTime(event.dtend)
    // A quiz open for a few days is one event that ends at its deadline.
    const lasts = end !== null && end > start
    const [dueDate = '', dueTime = ''] = (lasts ? end : start).split(' ')
    const isDeadline = DUE.some((pattern) => pattern.test(summary))
    if (lasts && !isDeadline) {
      const name = `${event.categories}|${summary}`
      series.set(name, [...(series.get(name) ?? []), event.uid])
    }
    events.set(event.uid, {
      id: event.uid,
      title: titleOf(summary),
      category: event.categories,
      dueDate,
      dueTime,
      notes: event.description.trim(),
      isDeadline,
    })
  }
  const meetings = [...series.values()].filter((ids) => ids.length >= SERIES).flat()
  for (const id of meetings) events.delete(id)
  return { events: [...events.values()], openings, meetings: meetings.length }
}
