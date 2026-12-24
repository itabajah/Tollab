import {
  TECHNION_SAP_BASE_URL,
  catalogUrls,
  parseCatalog,
  parseLastSemesters,
  type Catalog,
  type CatalogEntry,
  type CatalogSemesterRef,
} from './catalog'
import { fetchCachedJson } from './cachedJson'
import { parseYmd } from '@/lib/dates'

/** When the weekly classes of each semester run, with the days off in between. */
const SEMESTER_DATES_URL =
  'https://raw.githubusercontent.com/michael-maltsev/technion-calendar-events/gh-pages/latest.json'

export interface SemesterCalendar {
  startDate: string
  endDate: string
  daysOff: string[]
}

export interface CatalogSource {
  /** One semester's own courses; empty when the Technion has no file for it. */
  term: (ref: CatalogSemesterRef) => Promise<Catalog>
  /** The latest semesters together, the newest entry winning. */
  recent: () => Promise<Catalog>
  /** The official dates of a semester's classes; null when they aren't published. */
  semesterDates: (ref: CatalogSemesterRef) => Promise<SemesterCalendar | null>
}

export interface CatalogSourceOptions {
  fetchImpl?: typeof fetch
  baseUrl?: string
}

const ymdOrEmpty = (value: unknown) =>
  typeof value === 'string' && parseYmd(value) !== null ? value : ''

export function parseSemesterDates(raw: unknown, ref: CatalogSemesterRef): SemesterCalendar | null {
  if (typeof raw !== 'object' || raw === null) return null
  // The catalog counts semesters from 200, this file from 01.
  const key = `${ref.year}${String(ref.semester - 199).padStart(2, '0')}`
  const found = (raw as Record<string, unknown>)[key]
  if (typeof found !== 'object' || found === null) return null
  const { startDate, endDate, daysOff } = found as Record<string, unknown>
  const dates = {
    startDate: ymdOrEmpty(startDate),
    endDate: ymdOrEmpty(endDate),
    daysOff: Array.isArray(daysOff) ? daysOff.map(ymdOrEmpty).filter(Boolean) : [],
  }
  return dates.startDate || dates.endDate ? dates : null
}

/**
 * The public Technion data, one catalog file per semester. Files are large, so
 * each is downloaded when first needed and kept. A file that can't be had
 * counts as empty: an import goes on without the details it would have added.
 */
export function createCatalogSource(options: CatalogSourceOptions = {}): CatalogSource {
  const baseUrl = options.baseUrl ?? TECHNION_SAP_BASE_URL
  const load = (url: string) => fetchCachedJson(url, options.fetchImpl)
  const files = new Map<string, Promise<Catalog>>()
  let merged: Promise<Catalog> | null = null
  let dates: Promise<unknown> | null = null

  const term = (ref: CatalogSemesterRef): Promise<Catalog> => {
    const url = catalogUrls(baseUrl, ref.year, ref.semester).courses
    const file = files.get(url) ?? load(url).then(parseCatalog)
    files.set(url, file)
    return file
  }

  const loadRecent = async (): Promise<Catalog> => {
    const listed = await load(catalogUrls(baseUrl, 0, 0).lastSemesters)
    const catalogs = await Promise.all(parseLastSemesters(listed).map(term))
    const all = new Map<string, CatalogEntry>()
    for (const catalog of catalogs) {
      for (const [number, entry] of catalog) if (!all.has(number)) all.set(number, entry)
    }
    return all
  }

  return {
    term,
    recent: () => (merged ??= loadRecent()),
    semesterDates: async (ref) =>
      parseSemesterDates(await (dates ??= load(SEMESTER_DATES_URL)), ref),
  }
}
