/**
 * The Technion course catalog, as published once an hour per semester by
 * michael-maltsev/technion-sap-info-fetcher: reading it, and finding a course in it.
 */

import { examDatesSchema, type ExamDates, type ScheduleSlot } from '@/domain/model'
import { semesterTerm } from '@/domain/semester'
import { convertDdMmYyyy } from '@/lib/dates'
import { parseClassType } from './classTypes'
import {
  canonicalCourseName,
  canonicalCourseNumber,
  splitCourseNumber,
} from '@/domain/courseIdentity'
import type { ImportedClass } from './ics'

export const TECHNION_SAP_BASE_URL =
  'https://raw.githubusercontent.com/michael-maltsev/technion-sap-info-fetcher/gh-pages/'

/** A class as the catalog lists it, once for each registration group it belongs to. */
export type CatalogClass = ImportedClass & Pick<ScheduleSlot, 'group'>

export interface Midterm {
  moed: 'A' | 'B' | 'C'
  /** YYYY-MM-DD. */
  date: string
  /** 'HH:MM', or '' when not published. */
  start: string
  end: string
  /** Text the catalog adds, such as which students it is for. */
  note: string
}

export interface CatalogEntry {
  number: string
  name: string
  points: string
  lecturer: string
  faculty: string
  syllabus: string
  exams: ExamDates
  /** Who a final exam date is for, when it is only for some students. */
  examNotes: { A: string; B: string }
  midterms: Midterm[]
  classes: CatalogClass[]
}

const KEY_NUMBER = 'מספר מקצוע'
const KEY_NAME = 'שם מקצוע'
const KEY_POINTS = 'נקודות'
const KEY_LECTURER = 'אחראים'
const KEY_FACULTY = 'פקולטה'
const KEY_SYLLABUS = 'סילבוס'
const KEY_MOED_A = 'מועד א'
const KEY_MOED_B = 'מועד ב'
const KEY_MIDTERM = 'בוחן'
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']

function fieldText(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number') return String(value)
  return ''
}

/** "9:30 - 11:30" to ['09:30', '11:30']; two empty strings when there are no hours. */
function parseHours(text: string): [start: string, end: string] {
  const match = /(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/.exec(text)
  if (!match) return ['', '']
  const [, h1 = '', m1 = '', h2 = '', m2 = ''] = match
  return [`${h1.padStart(2, '0')}:${m1}`, `${h2.padStart(2, '0')}:${m2}`]
}

interface Sitting {
  date: string
  start: string
  end: string
  note: string
}

/**
 * Reads "13-07-2026 09:00 - 12:00 (הערה)", one sitting per line. The older data
 * wrote "בתאריך 13.07.2026 יום ב'". Lines without a real date are left out.
 */
function parseSittings(value: string): Sitting[] {
  return value.split('\n').flatMap((line) => {
    const match = /(?<!\d)(\d{2}[-./]\d{2}[-./]\d{4})(?!\d)/.exec(line)
    const date = match?.[1] ? convertDdMmYyyy(match[1]) : null
    if (!date) return []
    const [start, end] = parseHours(line)
    return [{ date, start, end, note: /\(([^)]*)\)/.exec(line)?.[1]?.trim() ?? '' }]
  })
}

const isRestricted = (sitting: Sitting) => sitting.note.includes('בלבד')

/** "(... בלבד)" marks a sitting that is only for some students; prefer one for everybody. */
const mainSitting = (value: string): Sitting | undefined => {
  const sittings = parseSittings(value)
  return sittings.find((s) => !isRestricted(s)) ?? sittings[0]
}

const restriction = (value: string) => {
  const main = mainSitting(value)
  return main && isRestricted(main) ? main.note : ''
}

function parseExams(general: Record<string, unknown>): ExamDates {
  const a = mainSitting(fieldText(general, KEY_MOED_A))
  const b = mainSitting(fieldText(general, KEY_MOED_B))
  return examDatesSchema.parse({
    ...(a && { moedA: a.date, moedAStart: a.start, moedAEnd: a.end }),
    ...(b && { moedB: b.date, moedBStart: b.start, moedBEnd: b.end }),
  })
}

function parseMidterms(general: Record<string, unknown>): Midterm[] {
  return (['A', 'B', 'C'] as const).flatMap((moed, i) =>
    parseSittings(fieldText(general, `${KEY_MIDTERM} מועד ${'אבג'[i]}`)).map((sitting) => ({
      moed,
      ...sitting,
    })),
  )
}

function parseClasses(item: unknown): CatalogClass[] {
  const schedule = (item as { schedule?: unknown }).schedule
  if (!Array.isArray(schedule)) return []
  return schedule.flatMap((raw: unknown) => {
    if (typeof raw !== 'object' || raw === null) return []
    const record = raw as Record<string, unknown>
    const day = DAYS.indexOf(fieldText(record, 'יום'))
    const [start, end] = parseHours(fieldText(record, 'שעה'))
    if (day === -1 || !start) return []
    const room = fieldText(record, 'חדר')
    const building = fieldText(record, 'בניין')
    return [
      {
        day,
        start,
        end,
        ...parseClassType(fieldText(record, 'סוג')),
        number: fieldText(record, 'מס.'),
        room: [building, room === '0' ? '' : room].filter(Boolean).join(' '),
        lecturer: fieldText(record, 'מרצה/מתרגל'),
        group: fieldText(record, 'קבוצה'),
      },
    ]
  })
}

/** SAP items nest the Hebrew fields under `general`; flat items are accepted too. */
function generalOf(item: unknown): Record<string, unknown> | null {
  if (typeof item !== 'object' || item === null) return null
  const record = item as Record<string, unknown>
  const general = record.general
  if (typeof general === 'object' && general !== null && !Array.isArray(general)) {
    return general as Record<string, unknown>
  }
  if (KEY_NUMBER in record) return record
  return null
}

/** Parses one semester's file into a catalog keyed by the digits of the course number. */
export function parseCatalog(raw: unknown): Map<string, CatalogEntry> {
  const catalog = new Map<string, CatalogEntry>()
  if (!Array.isArray(raw)) return catalog

  for (const item of raw) {
    const general = generalOf(item)
    if (!general) continue

    const number = fieldText(general, KEY_NUMBER)
    const key = canonicalCourseNumber(number)
    if (!key) continue

    catalog.set(key, {
      number,
      name: fieldText(general, KEY_NAME),
      points: fieldText(general, KEY_POINTS),
      lecturer: fieldText(general, KEY_LECTURER),
      faculty: fieldText(general, KEY_FACULTY),
      syllabus: fieldText(general, KEY_SYLLABUS),
      exams: parseExams(general),
      examNotes: {
        A: restriction(fieldText(general, KEY_MOED_A)),
        B: restriction(fieldText(general, KEY_MOED_B)),
      },
      midterms: parseMidterms(general),
      classes: parseClasses(item),
    })
  }

  return catalog
}

export type Catalog = ReadonlyMap<string, CatalogEntry>

type KnownClass = Pick<ScheduleSlot, 'day' | 'start' | 'type' | 'number'>

/**
 * Finds the catalog entries a course can be: by number when it has one, else by
 * its whole name. Every year about twenty names belong to two or more courses.
 * The course's classes usually tell those apart; when they don't, all of them
 * are returned and the user has to say which it is, because a wrong guess would
 * fill in another course's exam dates.
 */
export function matchCatalog(
  catalog: Catalog,
  course: { number: string; name: string; classes?: readonly KnownClass[] },
): CatalogEntry[] {
  const { number, name } = splitCourseNumber(course)
  const wantedNumber = canonicalCourseNumber(number)
  if (wantedNumber) {
    const entry = catalog.get(wantedNumber)
    return entry ? [entry] : []
  }

  const wantedName = canonicalCourseName(name)
  if (!wantedName) return []
  const named = [...catalog.values()].filter((e) => canonicalCourseName(e.name) === wantedName)
  if (named.length < 2) return named

  const score = (entry: CatalogEntry) =>
    (course.classes ?? []).filter((known) =>
      entry.classes.some(
        (c) =>
          c.day === known.day &&
          c.start === known.start &&
          (known.type === 'other' || c.type === known.type) &&
          (!known.number || c.number === known.number),
      ),
    ).length
  const best = Math.max(...named.map(score))
  const fitting = named.filter((entry) => score(entry) === best)
  return best > 0 && fitting.length === 1 ? fitting : named
}

/** An entry of another semester: good for a course's details, but not for its dates. */
export function withoutDates(entry: CatalogEntry): CatalogEntry {
  return {
    ...entry,
    exams: examDatesSchema.parse({}),
    examNotes: { A: '', B: '' },
    midterms: [],
    classes: [],
  }
}

export interface CatalogSemesterRef {
  year: number
  semester: number
}

/** The catalog file of a semester, from its saved term or its name. */
export function catalogTermOf(semester: { name: string; term: string }): CatalogSemesterRef | null {
  const [year, code] = semesterTerm(semester)?.split('-') ?? []
  return year && code ? { year: Number(year), semester: Number(code) } : null
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value)
  return null
}

/** Parses last_semesters.json ([{year, semester}, ...]); malformed entries are skipped. */
export function parseLastSemesters(raw: unknown): CatalogSemesterRef[] {
  if (!Array.isArray(raw)) return []
  const refs: CatalogSemesterRef[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const record = item as Record<string, unknown>
    const year = toFiniteNumber(record.year)
    const semester = toFiniteNumber(record.semester)
    if (year !== null && semester !== null) refs.push({ year, semester })
  }
  return refs
}

/** URLs of the SAP data files, mirroring the legacy construction. */
export function catalogUrls(
  baseUrl: string,
  year: number,
  semesterCode: number,
): { lastSemesters: string; courses: string } {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  return {
    lastSemesters: `${base}last_semesters.json`,
    courses: `${base}courses_${year}_${semesterCode}.json`,
  }
}
