/**
 * Reads the calendar file Moodle exports (Calendar, Export calendar). Its
 * format, from Moodle's calendar/export_execute.php: UID is the event's number,
 * which stays the same when the deadline moves, CATEGORIES the course's short
 * name, times are in UTC, and what an event is can only be told from its name.
 */

import { formatClock, formatYmd } from '@/lib/dates'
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
}

// Moodle saves the name in the language of whoever made the activity. The
// English forms are Moodle's own. Of the Hebrew ones, "יש להגיש את", "תאריך הגשה"
// and "נפתח ב" are on the Technion's Moodle; the others are guesses.
const OPENS = /\s+(?:opens|נפתחת?)$|^נפתחת?\s+ב[-\s]/i
const DUE = [
  /^נסגרת?\s+ב[-\s]\s*/,
  /\s+(?:is due|closes|נסגרת?)$/i,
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

/** "20270107T215900Z" as a moment; without the Z the time is local. */
function parseTime(value: string): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?/.exec(value)
  if (!match) return null
  const [y = 0, m = 0, d = 0, hh = 0, mi = 0, ss = 0] = match.slice(1, 7).map((n) => Number(n ?? 0))
  return match[7] ? new Date(Date.UTC(y, m - 1, d, hh, mi, ss)) : new Date(y, m - 1, d, hh, mi, ss)
}

export function readMoodleCalendar(text: string): MoodleCalendar {
  if (!text.includes('BEGIN:VCALENDAR')) throw new ImportReadError('This is not a calendar file.')
  if (!isMoodleCalendar(text)) {
    throw new ImportReadError('This calendar file is not from Moodle.')
  }
  const events = new Map<string, MoodleEvent>()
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
    const due = lasts ? end : start
    events.set(event.uid, {
      id: event.uid,
      title: titleOf(summary),
      category: event.categories,
      dueDate: formatYmd(due),
      dueTime: formatClock(due),
      notes: event.description.trim(),
      isDeadline: DUE.some((pattern) => pattern.test(summary)),
    })
  }
  return { events: [...events.values()], openings }
}
