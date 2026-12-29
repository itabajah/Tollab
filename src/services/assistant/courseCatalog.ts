import { DAY_NAMES } from '@/domain/dateDoubt'
import type { NewCourse } from '@/domain/assistant'
import { canonicalCourseName, canonicalCourseNumber } from '@/domain/courseIdentity'
import type { AppData, Semester } from '@/domain/model'
import { catalogGroups, catalogImport, searchCatalog } from '../importers/addFromCatalog'
import { applyImport } from '../importers/applyImport'
import {
  catalogTermOf,
  matchCatalog,
  withoutDates,
  type Catalog,
  type CatalogEntry,
} from '../importers/catalog'
import {
  createCatalogSource,
  type CatalogSource,
  type SemesterCalendar,
} from '../importers/catalogSource'

/**
 * The Technion course catalog for the assistant. The agent has no tools, so when it
 * needs a course it says which one, and gets what is found here with the same
 * question once more. The catalog is public and is read on this device: nothing
 * about the student goes to whoever publishes it.
 */

/** With all their details, a few courses are already a long text. */
const DETAILED_MAX = 6
/** For the rest, enough to ask which one is meant. */
const LISTED_MAX = 8
const SYLLABUS_MAX = 500
const NOTES_MAX = 700
const GROUPS_MAX = 30

export interface CourseLookup {
  /** What the agent is told. */
  facts: Record<string, unknown>
  /** The courses it was told all about. Only these can be added. */
  numbers: string[]
}

export interface CourseCatalog {
  /** Finds courses by number, by words of the name, or by the id of one in the semester. */
  lookup: (semester: Semester, wanted: readonly string[]) => Promise<CourseLookup>
  /** A course that was looked up, with the classes of a group. Null when there is none. */
  newCourse: (
    data: AppData,
    semester: Semester,
    choice: { number: string; group: string },
  ) => NewCourse | null
}

/** No group has this name, so none of the classes are taken. */
const NO_GROUP = 'none'

/** Leaves out what the catalog doesn't say. */
const known = (facts: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(facts).filter(
      ([, value]) => value && !(Array.isArray(value) && value.length === 0),
    ),
  )

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

const examFact = (date: string, start: string, note: string) =>
  date ? [date, start, note && `(${note})`].filter(Boolean).join(' ') : ''

function groupFacts(entry: CatalogEntry) {
  return catalogGroups(entry)
    .slice(0, GROUPS_MAX)
    .map(({ group, classes }) => ({
      group,
      classes: classes.map((c) =>
        [DAY_NAMES[c.day], `${c.start}-${c.end}`, c.type === 'other' ? c.title : c.type, c.lecturer]
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' '),
      ),
    }))
}

const briefly = ({ number, name, points, faculty }: CatalogEntry) => ({
  number,
  name,
  points,
  faculty,
})

const fully = (entry: CatalogEntry) =>
  known({
    ...briefly(entry),
    lecturer: entry.lecturer,
    prerequisites: entry.prerequisites,
    take_together_with: entry.corequisites,
    no_extra_credit_with: entry.noExtraCredit,
    moed_a: examFact(entry.exams.moedA, entry.exams.moedAStart, entry.examNotes.A),
    moed_b: examFact(entry.exams.moedB, entry.exams.moedBStart, entry.examNotes.B),
    midterms: entry.midterms.map((m) => examFact(m.date, m.start, m.note)),
    groups: groupFacts(entry),
    notes: cut(entry.notes, NOTES_MAX),
    syllabus: cut(entry.syllabus, SYLLABUS_MAX),
  })

/** Entries with at least half of the words, the most first: a name is rarely remembered whole. */
function similar(catalog: Catalog, query: string): CatalogEntry[] {
  const words = canonicalCourseName(query)
    .split(' ')
    .filter((word) => word.length > 1)
    // "ההפעלה" is "הפעלה" with a prefix. Of a word without one, the rest still fits.
    .map((word) => word.replace(/^[הבלוש](?=\p{L}{3})/u, ''))
  if (words.length < 2) return []
  return [...catalog.values()]
    .map((entry) => {
      const name = canonicalCourseName(entry.name)
      return { entry, hits: words.filter((word) => name.includes(word)).length }
    })
    .filter(({ hits }) => hits * 2 >= words.length)
    .sort((a, b) => b.hits - a.hits || a.entry.name.length - b.entry.name.length)
    .slice(0, LISTED_MAX)
    .map(({ entry }) => entry)
}

/** The catalog itself writes both, sometimes for the same course. */
const spellings = (text: string) => [
  ...new Set([text, text.replace(/פיזיק/g, 'פיסיק'), text.replace(/פיסיק/g, 'פיזיק')]),
]

/** The courses that can be meant, the likeliest first. */
function find(catalog: Catalog, semester: Semester, wanted: string): CatalogEntry[] {
  const own = semester.courses.find(({ id }) => id === wanted)
  if (own) return matchCatalog(catalog, { ...own, classes: own.schedule })
  if (/^[\d\s-]+$/.test(wanted)) {
    const exact = catalog.get(canonicalCourseNumber(wanted))
    return exact ? [exact] : searchCatalog(catalog, wanted.replace(/\D/g, ''), LISTED_MAX)
  }
  const names = spellings(wanted)
  const found = [...new Set(names.flatMap((name) => searchCatalog(catalog, name, LISTED_MAX)))]
  const exact = names.map(canonicalCourseName)
  const named = found.filter(({ name }) => exact.includes(canonicalCourseName(name)))
  if (named.length > 0) return named
  return found.length > 0 ? found.slice(0, LISTED_MAX) : similar(catalog, wanted)
}

export function createCourseCatalog(
  openSource: () => CatalogSource = createCatalogSource,
): CourseCatalog {
  let source: CatalogSource | null = null
  let term: { of: string; catalog: Catalog; dates: SemesterCalendar | null } | null = null

  const termKey = (semester: Semester) => {
    const ref = catalogTermOf(semester)
    return ref ? `${ref.year}-${ref.semester}` : ''
  }

  /** The semester's own courses. Empty when it has no file, or it can't be had right now. */
  const open = async (semester: Semester): Promise<Catalog> => {
    const ref = catalogTermOf(semester)
    const of = termKey(semester)
    if (term?.of === of && term.catalog.size > 0) return term.catalog
    // A source remembers a download that failed, so another try needs a new one.
    source = openSource()
    const [catalog, dates] = ref
      ? await Promise.all([
          source.term(ref),
          semester.startDate && semester.endDate ? null : source.semesterDates(ref),
        ])
      : [new Map<string, CatalogEntry>(), null]
    term = { of, catalog, dates }
    return catalog
  }

  return {
    async lookup(semester, wanted) {
      const catalog = await open(semester)
      let recent: Catalog | null = null
      const older = async () => (recent ??= await source!.recent())

      const numbers = new Set<string>()
      let detailed = 0
      const lookedUp = []
      for (const text of wanted) {
        const here = find(catalog, semester, text)
        // Its details are still good to know, but not when it is taught.
        const entries =
          here.length > 0 ? here : find(await older(), semester, text).map(withoutDates)
        const isFew = entries.length <= 2 || here.some((e) => e.number === text)
        const full = isFew && detailed + entries.length <= DETAILED_MAX
        if (full) detailed += entries.length
        if (full && here.length > 0) for (const { number } of here) numbers.add(number)
        lookedUp.push({
          asked: text,
          ...(entries.length > 0 && here.length === 0 ? { not_taught_this_semester: true } : {}),
          found: entries.map(full ? fully : briefly),
        })
      }

      const text = JSON.stringify(
        lookedUp.flatMap(({ found }) =>
          (found as Partial<Record<string, unknown>>[]).map((f) => [
            f.prerequisites,
            f.take_together_with,
          ]),
        ),
      )
      const mentioned = [...new Set(text.match(/\d{8}/g) ?? [])]
      if (mentioned.some((number) => !catalog.has(number))) await older()
      const nameOf = (number: string) => (catalog.get(number) ?? recent?.get(number))?.name
      const names = Object.fromEntries(
        mentioned.flatMap((number) => {
          const name = nameOf(number)
          return name ? [[number, name]] : []
        }),
      )

      const isMissing = catalog.size === 0 && (await older()).size === 0
      return {
        facts: isMissing
          ? { unavailable: true }
          : { looked_up: lookedUp, ...(mentioned.length > 0 ? { course_names: names } : {}) },
        numbers: [...numbers],
      }
    },

    newCourse(data, semester, { number, group }) {
      if (!term || term.of !== termKey(semester)) return null
      const entry = term.catalog.get(canonicalCourseNumber(number))
      if (!entry) return null
      const groups = catalogGroups(entry)
      if (group && !groups.some((g) => g.group === group)) return null
      // With a single group there is nothing to choose.
      const own = group || (groups.length === 1 ? groups[0]!.group : NO_GROUP)
      const imported = catalogImport(entry, own, semester, term.catalog, term.dates)
      const result = applyImport(
        { ...data, semesters: [semester] },
        imported,
        {},
        semester.id,
      ).data.semesters.find(({ id }) => id === semester.id)
      const course = result?.courses.find(({ id }) => semester.courses.every((c) => c.id !== id))
      if (!result || !course) return null
      const { startDate, endDate, daysOff } = result
      return {
        course,
        ...(term.dates ? { dates: { startDate, endDate, daysOff } } : {}),
        someStudents: [entry.examNotes.A, entry.examNotes.B].some(Boolean),
      }
    },
  }
}
