/**
 * Reads a Cheesefork calendar export (.ics). Weekly classes are grouped per
 * course name, and "מועד א" / "מועד ב" events become exam dates. The file never
 * holds course numbers; those come from the Technion catalog later.
 */

import { examDatesSchema, type ExamDates, type ScheduleSlot } from '@/domain/model'
import { formatYmd, parseIcsDate } from '@/lib/dates'
import { parseClassType } from './classTypes'
import { isSameCourse, splitCourseNumber } from '@/domain/courseIdentity'

/** What an import knows about one weekly class. */
export type ImportedClass = Pick<
  ScheduleSlot,
  'day' | 'start' | 'end' | 'type' | 'number' | 'title' | 'room' | 'lecturer'
> &
  // Only the catalog knows the registration group.
  Partial<Pick<ScheduleSlot, 'group'>>

export interface CalendarCourse {
  name: string
  number: string
  classes: ImportedClass[]
  exams: ExamDates
  /**
   * False for an event that may not be a course at all, such as one the user
   * drew in Cheesefork ("עבודה").
   */
  isCourse: boolean
}

export interface ParsedCalendar {
  courses: CalendarCourse[]
  /** The semester written in the file, such as "Spring 2026". */
  semesterName: string | null
  /** When the weekly classes run, as far as the file tells. */
  startDate: string
  endDate: string
  daysOff: string[]
}

/** Translates Hebrew season names to English; anything else passes through. */
export function translateSemesterName(name: string): string {
  return name.replace('אביב', 'Spring').replace('חורף', 'Winter').replace('קיץ', 'Summer')
}

/**
 * Splits ICS text into logical (unfolded) lines: physical lines are separated
 * by CRLF/LF/CR and a line starting with a space or tab continues the previous
 * one — the single leading whitespace char is dropped (RFC 5545 folding).
 */
export function unfoldIcsLines(text: string): string[] {
  const lines: string[] = []
  let current: string | null = null
  for (const raw of text.split(/\r\n|\n|\r/)) {
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && current !== null) {
      current += raw.slice(1)
    } else {
      if (current !== null) lines.push(current)
      current = raw
    }
  }
  if (current !== null) lines.push(current)
  return lines
}

/** Unescapes RFC 5545 TEXT values: `\n`, `\N`, `\,`, `\;`, `\\`. */
function unescapeIcsText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, ch: string) => (ch === 'n' || ch === 'N' ? '\n' : ch))
}

export interface IcsEvent {
  uid: string
  /** The course's short name in a Moodle file. */
  categories: string
  summary: string
  description: string
  location: string
  dtstart: string
  dtend: string
  rrule: string
  exdates: string[]
}

/** Moodle writes its name in the file, and its events mean something else than Cheesefork's. */
export const isMoodleCalendar = (text: string) => /^PRODID.*moodle/im.test(text)

export function collectEvents(lines: string[]): { events: IcsEvent[]; calendarName: string } {
  const events: IcsEvent[] = []
  let calendarName = ''
  let current: IcsEvent | null = null
  // Depth of components nested inside the current VEVENT (a VALARM, or any
  // other BEGIN:<x>). While > 0 the immediately-enclosing component is not the
  // VEVENT, so its SUMMARY/DESCRIPTION/... must not overwrite the event's own.
  let nestedDepth = 0

  for (const line of lines) {
    const colonIdx = line.indexOf(':')
    if (colonIdx === -1) continue
    // Property parameters (";TZID=..." etc.) are irrelevant here.
    const key = line.slice(0, colonIdx).split(';')[0] ?? ''
    const value = line.slice(colonIdx + 1).trim()

    if (key === 'BEGIN' && value === 'VEVENT' && current === null) {
      current = {
        uid: '',
        categories: '',
        summary: '',
        description: '',
        location: '',
        dtstart: '',
        dtend: '',
        rrule: '',
        exdates: [],
      }
    } else if (key === 'BEGIN' && current !== null) {
      nestedDepth++
    } else if (key === 'END' && nestedDepth > 0) {
      nestedDepth--
    } else if (key === 'END' && value === 'VEVENT' && current !== null) {
      events.push(current)
      current = null
    } else if (current !== null && nestedDepth === 0) {
      if (key === 'UID') current.uid = value
      else if (key === 'CATEGORIES') current.categories = unescapeIcsText(value).trim()
      else if (key === 'SUMMARY') current.summary = unescapeIcsText(value)
      else if (key === 'DESCRIPTION') current.description = unescapeIcsText(value)
      else if (key === 'LOCATION') current.location = unescapeIcsText(value)
      else if (key === 'DTSTART') current.dtstart = value
      else if (key === 'DTEND') current.dtend = value
      else if (key === 'RRULE') current.rrule = value
      else if (key === 'EXDATE') current.exdates.push(...value.split(','))
    } else if ((key === 'X-WR-CALNAME' || key === 'NAME') && current === null && !calendarName) {
      // Cheesefork names the calendar with the RFC 7986 `NAME` property, not the
      // older `X-WR-CALNAME`; accept either (first non-empty wins) so the imported
      // semester is named from the file (e.g. "Spring 2026") rather than falling
      // back to a generic "Imported Semester".
      calendarName = unescapeIcsText(value)
    }
  }

  return { events, calendarName }
}

// Optional geresh (ASCII apostrophe or U+05F3) and optional dash before the
// course name, e.g. "מבחן מועד א׳ - אלגוריתמים 1".
const EXAM_RE = /מועד ([אב])['׳]?\s*[-–]?\s*(.+)/

function hhmm(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

interface ExamEvent {
  courseName: string
  moed: 'moedA' | 'moedB'
  date: string
  start: string
  end: string
}

function parseExamEvent(event: IcsEvent): ExamEvent | null {
  // "בוחן" is a midterm, which has a Moed A and B of its own.
  const match = event.summary.includes('בוחן') ? null : EXAM_RE.exec(event.summary)
  const courseName = match?.[2]?.trim()
  const start = parseIcsDate(event.dtstart)
  if (!match || !courseName || !start) return null
  // An exam without known hours is an all-day event.
  const end = parseIcsDate(event.dtend)
  const timed = event.dtstart.includes('T') && hhmm(start) !== '00:00'
  return {
    courseName,
    moed: match[1] === 'א' ? 'moedA' : 'moedB',
    date: formatYmd(start),
    start: timed ? hhmm(start) : '',
    end: timed && end && event.dtend.includes('T') ? hhmm(end) : '',
  }
}

/** "הרצאה 10 - אלגוריתמים 1" is class type, class number and course name. */
function parseClassEvent(event: IcsEvent): Omit<CalendarCourse, 'exams'> | null {
  const start = parseIcsDate(event.dtstart)
  const end = parseIcsDate(event.dtend)
  if (!start || !end) return null

  const separator = event.summary.indexOf(' - ')
  const label = separator === -1 ? '' : event.summary.slice(0, separator).trim()
  const rest = event.summary.slice(separator === -1 ? 0 : separator + 3).trim()
  const numbered = splitCourseNumber({ number: '', name: event.summary })
  // "234247 - אלגוריתמים 1" has the course number where the type would be.
  const course = numbered.number ? numbered : splitCourseNumber({ number: '', name: rest })
  const [, kind = '', number = ''] = numbered.number ? [] : (/^(.*?)\s*(\d*)$/s.exec(label) ?? [])
  const { type, title } = parseClassType(kind)

  return {
    ...course,
    isCourse: course.number !== '' || type !== 'other' || number !== '',
    classes: [
      {
        day: start.getDay(),
        start: hhmm(start),
        end: hhmm(end),
        type,
        number,
        title,
        room: event.location.trim(),
        lecturer: event.description.trim(),
      },
    ],
  }
}

const isSameClass = (a: ImportedClass, b: ImportedClass) =>
  a.day === b.day &&
  a.start === b.start &&
  a.end === b.end &&
  a.type === b.type &&
  a.number === b.number &&
  a.title === b.title

// A Hebrew season name followed by a year ("אביב 2026", "חורף 2025-2026").
const SEASON_YEAR_RE = /(אביב|חורף|קיץ)\s*(\d{4}(?:\s*[-–/]\s*\d{4})?)/

function findSemesterHint(texts: readonly string[]): string | null {
  for (const text of texts) {
    const match = SEASON_YEAR_RE.exec(text)
    const season = match?.[1]
    const year = match?.[2]
    if (season && year) return translateSemesterName(`${season} ${year.replace(/\s+/g, '')}`)
  }
  return null
}

/** The day before the one an `UNTIL=20270129T000000Z` rule stops at. */
function lastClassDay(rrule: string): string {
  const until = parseIcsDate(/UNTIL=([\dT]+)/.exec(rrule)?.[1] ?? '')
  if (!until) return ''
  // Only midnight excludes its own day.
  const midnight = until.getHours() === 0 && until.getMinutes() === 0
  return formatYmd(
    new Date(until.getFullYear(), until.getMonth(), until.getDate() - (midnight ? 1 : 0)),
  )
}

export function parseIcs(text: string): ParsedCalendar {
  const { events, calendarName } = collectEvents(unfoldIcsLines(text))
  const courses: CalendarCourse[] = []
  const exams: ExamEvent[] = []
  const firstDays: string[] = []
  const lastDays: string[] = []
  const daysOff = new Set<string>()

  for (const event of events) {
    if (!event.summary || !event.dtstart) continue
    const exam = parseExamEvent(event)
    if (exam) {
      exams.push(exam)
      continue
    }
    const parsed = parseClassEvent(event)
    if (!parsed) continue

    const course = courses.find((c) => c.name === parsed.name && c.number === parsed.number)
    if (!course) courses.push({ ...parsed, exams: examDatesSchema.parse({}) })
    else {
      course.isCourse ||= parsed.isCourse
      // Some exports repeat the event every week instead of using a rule.
      course.classes.push(
        ...parsed.classes.filter((c) => !course.classes.some((other) => isSameClass(c, other))),
      )
    }

    const last = lastClassDay(event.rrule)
    if (!last) continue
    lastDays.push(last)
    firstDays.push(formatYmd(parseIcsDate(event.dtstart)!))
    for (const exdate of event.exdates) {
      const day = parseIcsDate(exdate)
      if (day) daysOff.add(formatYmd(day))
    }
  }

  for (const exam of exams) {
    let course = courses.find((c) => isSameCourse(c, { number: '', name: exam.courseName }))
    if (!course) {
      // A course can have an exam and no weekly classes.
      course = {
        ...splitCourseNumber({ number: '', name: exam.courseName }),
        classes: [],
        exams: examDatesSchema.parse({}),
        isCourse: true,
      }
      courses.push(course)
    }
    course.exams[exam.moed] = exam.date
    course.exams[`${exam.moed}Start`] = exam.start
    course.exams[`${exam.moed}End`] = exam.end
  }

  return {
    courses,
    semesterName: findSemesterHint([calendarName, ...events.map((e) => e.summary)]),
    startDate: firstDays.sort()[0] ?? '',
    endDate: lastDays.sort().at(-1) ?? '',
    daysOff: [...daysOff].sort(),
  }
}
