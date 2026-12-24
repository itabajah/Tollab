import { canonicalCourseNumber, isSameCourse } from '@/domain/courseIdentity'
import { examDatesSchema, type Course, type ExamDates, type Semester } from '@/domain/model'
import { buildSemesterRange, semesterName, semesterTerm, type SemesterRef } from '@/domain/semester'
import { t } from '@/lib/i18n'
import {
  catalogTermOf,
  lookalikes,
  matchCatalog,
  withoutDates,
  type Catalog,
  type CatalogEntry,
  type KnownCourse,
} from './catalog'
import { createCatalogSource, type CatalogSource, type SemesterCalendar } from './catalogSource'
import { fetchViaProxies } from './corsProxy'
import { isMoodleCalendar, parseIcs, translateSemesterName, type ImportedClass } from './ics'

/**
 * The reading half of an import: gets the schedule and everything the Technion
 * publishes about its courses, and works out which course is which. It knows
 * nothing of what the user has saved; applyImport puts the two together.
 */

export interface ImportedCourse {
  /** Identifies the course within the import. */
  key: string
  name: string
  number: string
  classes: ImportedClass[]
  exams: ExamDates
  /** False for an event that is probably not a course; left out unless the user adds it. */
  isCourse: boolean
  /** What it can be in the catalog. More than one: the user has to choose. */
  matches: CatalogEntry[]
  /** Courses whose number may have been saved for this one by mistake. */
  lookalikes?: CatalogEntry[]
  /** Saved exam dates that belong to another semester or course. */
  strayExams?: StrayExam[]
}

export interface StrayExam {
  date: string
  /** The catalog has it elsewhere. Otherwise it is only far from the exams of the semester. */
  certain: boolean
}

export interface ImportedSemester {
  name: string
  /** Catalog term such as '2026-201', '' when unknown. */
  term: string
  dates: SemesterCalendar | null
  /** Whether the dates are the Technion's, not just what the file implies. */
  datesAreOfficial: boolean
  /** What the file implies, for a date the Technion hasn't published. */
  fileDates?: Pick<SemesterCalendar, 'startDate' | 'endDate'>
  courses: ImportedCourse[]
}

export class ImportReadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportReadError'
  }
}

/** Matches in the semester's own catalog, else the course's details from another one. */
export async function findInCatalogs(
  course: KnownCourse,
  own: Catalog,
  source: CatalogSource,
): Promise<CatalogEntry[]> {
  const matches = matchCatalog(own, course)
  if (matches.length > 0) return matches
  return matchCatalog(await source.recent(), course).map(withoutDates)
}

/** The semester a file is for, when neither the file nor its name says so. */
function semesterByDate(ymd: string): string | null {
  const [year = 0, month = 0] = ymd.split('-').map(Number)
  if (!year) return null
  if (month >= 10) return semesterName('Winter', year)
  if (month === 1) return semesterName('Winter', year - 1)
  if (month >= 3 && month <= 6) return semesterName('Spring', year)
  return month === 8 ? semesterName('Summer', year) : null
}

/** Reads the text of a Cheesefork calendar. `fallbackName` is used when it names no semester. */
export async function readCalendar(
  text: string,
  fallbackName: string,
  source: CatalogSource,
): Promise<ImportedSemester> {
  if (!text.includes('BEGIN:VCALENDAR')) {
    throw new ImportReadError(t.import.errors.notCalendar)
  }
  if (isMoodleCalendar(text)) {
    throw new ImportReadError(t.import.errors.isMoodle)
  }
  const calendar = parseIcs(text)
  const name =
    calendar.semesterName ??
    semesterByDate(calendar.startDate) ??
    (translateSemesterName(fallbackName).trim() || t.import.importedSemester)
  const ref = catalogTermOf({ name, term: '' })
  const [own, official] = await Promise.all([
    ref ? source.term(ref) : new Map<string, CatalogEntry>(),
    ref ? source.semesterDates(ref) : null,
  ])

  const courses: ImportedCourse[] = []
  for (const course of calendar.courses) {
    const matches = await findInCatalogs(course, own, source)
    courses.push({
      ...course,
      key: `${course.number}|${course.name}`,
      isCourse: course.isCourse || matches.length > 0,
      matches,
      lookalikes: lookalikes(own, course),
    })
  }

  const { startDate, endDate, daysOff } = calendar
  return {
    name,
    term: semesterTerm({ name, term: '' }) ?? '',
    dates: official ?? (endDate ? { startDate, endDate, daysOff } : null),
    datesAreOfficial: official !== null,
    fileDates: { startDate, endDate },
    courses,
  }
}

/**
 * The saved exam dates that can't be of this semester. Tollab used to take dates
 * from whichever recent semester had the course, or from a course with a similar
 * name, and they stay where the Technion lists no exam to replace them.
 */
async function findStrayExams(
  { number, exams }: Course,
  matches: readonly CatalogEntry[],
  own: Catalog,
  source: CatalogSource,
): Promise<StrayExam[]> {
  const listed = [...own.values()]
    .flatMap((entry) => [entry.exams.moedA, entry.exams.moedB])
    .filter(Boolean)
    .sort()
  const [first, last] = [listed[0], listed.at(-1)]
  if (!first || !last || matches.length === 0) return []
  const unlisted = (['moedA', 'moedB'] as const).filter(
    (moed) => exams[moed] && matches.some((entry) => !entry.exams[moed]),
  )
  if (unlisted.length === 0) return []
  const saved = canonicalCourseNumber(number)
  const origins = [own.get(saved), (await source.recent()).get(saved)]
  return unlisted.flatMap((moed) => {
    const date = exams[moed]
    const certain = origins.some((entry) => entry?.exams[moed] === date)
    return certain || date < first || date > last ? [{ date, certain }] : []
  })
}

/**
 * The saved courses of a semester, looked up again in the catalog. Has no
 * classes, so applying it only fills in details, exam dates and semester dates.
 */
export async function readCatalogFor(
  semester: Semester,
  source: CatalogSource = createCatalogSource(),
): Promise<ImportedSemester> {
  const ref = catalogTermOf(semester)
  const own = ref ? await source.term(ref) : new Map<string, CatalogEntry>()
  const courses = await Promise.all(
    semester.courses.map(async (course) => {
      const known = { ...course, classes: course.schedule }
      const inOwn = matchCatalog(own, known)
      // Tollab once took the number from any recent semester. When this one doesn't
      // have that number but does have a course of the name, the number was wrong.
      const recent = inOwn.length > 0 ? null : await source.recent()
      const mistaken =
        recent && lookalikes(recent, course).some((e) => isSameCourse(e, { ...course, name: '' }))
      const renamed = mistaken ? matchCatalog(own, { ...known, number: '' }) : []
      const matches =
        [inOwn, renamed, recent ? matchCatalog(recent, known).map(withoutDates) : []].find(
          (found) => found.length > 0,
        ) ?? []
      return {
        key: course.id,
        name: course.name,
        // The saved number is not an answer, just what is known so far.
        number: '',
        classes: [],
        exams: examDatesSchema.parse({}),
        isCourse: true,
        matches,
        lookalikes: lookalikes(recent ?? own, course),
        strayExams: await findStrayExams(course, matches, own, source),
      }
    }),
  )
  return {
    name: semester.name,
    term: semesterTerm(semester) ?? '',
    dates: ref ? await source.semesterDates(ref) : null,
    datesAreOfficial: true,
    courses,
  }
}

export interface FetchOptions {
  fetchImpl?: typeof fetch
  delayFn?: (ms: number) => Promise<void>
}

/**
 * Downloads a calendar link. A public proxy that has rate-limited us answers 200
 * with its own HTML page; the check for a calendar moves on to the next proxy.
 */
export function fetchCalendar(url: string, options: FetchOptions = {}): Promise<string> {
  return fetchViaProxies(url, {
    validate: (body) => body.includes('BEGIN:VCALENDAR'),
    ...options,
  })
}

/** Cheesefork's file name for a semester, e.g. `winter-2024-2025.ics`. */
export function icsFileName(ref: SemesterRef): string {
  const yearPart = ref.season === 'Winter' ? `${ref.year}-${ref.year + 1}` : `${ref.year}`
  return `${ref.season.toLowerCase()}-${yearPart}.ics`
}

/** The folder of a calendar link; Cheesefork keeps all of a user's semesters in one. */
export function calendarFolder(url: string): string | null {
  return /^(.*\/)[^/]+\.ics$/i.exec(url)?.[1] ?? null
}

export interface RangeProgress {
  completed: number
  total: number
  /** The semester being fetched. */
  current: string
}

export interface ImportedRange {
  semesters: ImportedSemester[]
  /** Names of semesters without a calendar, or with an empty one. */
  skipped: string[]
}

/** Reads every semester from `start` to `end` next to the given calendar link. */
export async function readCalendarRange(
  sampleUrl: string,
  start: SemesterRef,
  end: SemesterRef,
  source: CatalogSource,
  options: FetchOptions & { onProgress?: (progress: RangeProgress) => void } = {},
): Promise<ImportedRange> {
  const { onProgress, ...fetchOptions } = options
  const folder = calendarFolder(sampleUrl)
  if (!folder) throw new ImportReadError(t.import.errors.notIcs)
  const range = buildSemesterRange(start, end)
  if (range.length === 0) {
    throw new ImportReadError(t.import.errors.startAfterEnd)
  }

  const semesters: ImportedSemester[] = []
  const skipped: string[] = []
  for (const [completed, ref] of range.entries()) {
    const name = semesterName(ref.season, ref.year)
    onProgress?.({ completed, total: range.length, current: name })
    try {
      const text = await fetchCalendar(folder + icsFileName(ref), fetchOptions)
      const semester = await readCalendar(text, name, source)
      if (semester.courses.some((course) => course.isCourse)) semesters.push(semester)
      else skipped.push(name)
    } catch {
      skipped.push(name)
    }
  }
  return { semesters, skipped }
}
