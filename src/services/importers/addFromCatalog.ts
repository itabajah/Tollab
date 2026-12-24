import { canonicalCourseName, canonicalCourseNumber, isSameCourse } from '@/domain/courseIdentity'
import { examDatesSchema, type Course, type Semester } from '@/domain/model'
import { semesterTerm } from '@/domain/semester'
import {
  lookalikes,
  matchCatalog,
  type Catalog,
  type CatalogClass,
  type CatalogEntry,
} from './catalog'
import type { SemesterCalendar } from './catalogSource'
import type { ImportedSemester } from './readImport'

/** Adding one course straight from the Technion catalog, as an import of a single course. */

const DEFAULT_LIMIT = 30

/** The six digits the number had before it was widened to eight, '' for a newer course. */
function oldNumber(number: string): string {
  const match = /^0(\d{3})0(\d{3})$/.exec(canonicalCourseNumber(number))
  return match ? `${match[1]}${match[2]}` : ''
}

/** Finds courses by the start of their number, or by words of their name. */
export function searchCatalog(
  catalog: Catalog,
  query: string,
  limit = DEFAULT_LIMIT,
): CatalogEntry[] {
  const text = canonicalCourseName(query)
  if (!text) return []
  const entries = [...catalog.values()]
  if (/^\d+$/.test(text)) {
    return entries
      .filter((e) => e.number.startsWith(text) || oldNumber(e.number).startsWith(text))
      .slice(0, limit)
  }
  const words = text.split(' ')
  const named = entries
    .map((entry) => ({ entry, name: canonicalCourseName(entry.name) }))
    .filter(({ name }) => words.every((word) => name.includes(word)))
  return [
    ...named.filter(({ name }) => name.startsWith(text)),
    ...named.filter(({ name }) => !name.startsWith(text)),
  ]
    .slice(0, limit)
    .map(({ entry }) => entry)
}

export interface CatalogGroup {
  group: string
  classes: CatalogClass[]
}

/** The registration groups of a course; a student takes the classes of one of them. */
export function catalogGroups(entry: CatalogEntry): CatalogGroup[] {
  const groups = new Map<string, CatalogClass[]>()
  for (const c of entry.classes) groups.set(c.group, [...(groups.get(c.group) ?? []), c])
  return [...groups].map(([group, classes]) => ({ group, classes }))
}

/** The saved course that a catalog entry is, also when it was saved with another's number. */
export function savedCourseOf(
  entry: CatalogEntry,
  semester: Semester,
  catalog: Catalog,
): Course | undefined {
  return semester.courses.find((course) => {
    const matches = matchCatalog(catalog, { ...course, classes: course.schedule })
    return matches.length === 1 ? matches[0]!.number === entry.number : isSameCourse(course, entry)
  })
}

/**
 * The import that puts a course with the classes of one group into a semester.
 * Applying it for a course that is already there switches it to that group.
 */
export function catalogImport(
  entry: CatalogEntry,
  group: string,
  semester: Semester,
  catalog: Catalog,
  /** The Technion's dates, for a semester that has none yet. */
  dates: SemesterCalendar | null = null,
): ImportedSemester {
  return {
    name: semester.name,
    term: semesterTerm(semester) ?? '',
    dates,
    datesAreOfficial: dates !== null,
    courses: [
      {
        key: savedCourseOf(entry, semester, catalog)?.id ?? entry.number,
        name: entry.name,
        number: entry.number,
        classes: entry.classes.filter((c) => c.group === group),
        exams: examDatesSchema.parse({}),
        isCourse: true,
        matches: [entry],
        lookalikes: lookalikes(catalog, entry),
      },
    ],
  }
}
