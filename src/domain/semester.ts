import { t } from '@/lib/i18n'
import { semesterSchema, type Semester } from './model'

/**
 * Semester naming follows the Technion academic year:
 * Winter spans two calendar years ("Winter 2024-2025"); Spring and Summer sit
 * in a single year. Sorting is newest-first by year, then by season within the
 * academic year (Winter > Summer > Spring). Hebrew and Arabic names
 * are recognized too.
 */

export function extractYear(name: string): number {
  const match = /\d{4}/.exec(name)
  return match ? Number(match[0]) : 0
}

export function seasonOf(name: string): Season | null {
  const lower = name.toLowerCase()
  if (lower.includes('spring') || lower.includes('אביב') || lower.includes('ربيع')) return 'Spring'
  if (lower.includes('summer') || lower.includes('קיץ') || lower.includes('صيف')) return 'Summer'
  if (lower.includes('winter') || lower.includes('חורף') || lower.includes('شتا')) return 'Winter'
  return null
}

/** Chronological rank within a year number (1-3), or 0 for a name without a season. */
export function seasonValue(name: string): number {
  const season = seasonOf(name)
  return season === null ? 0 : SEASON_ORDER.indexOf(season) + 1
}

export function compareSemesters(a: { name: string }, b: { name: string }): number {
  const yearA = extractYear(a.name)
  const yearB = extractYear(b.name)
  if (yearA !== yearB) return yearB - yearA
  return seasonValue(b.name) - seasonValue(a.name)
}

export function sortSemesters<T extends { name: string }>(semesters: readonly T[]): T[] {
  return [...semesters].sort(compareSemesters)
}

export type Season = 'Winter' | 'Spring' | 'Summer'

export function semesterName(season: Season, year: number): string {
  return season === 'Winter' ? `Winter ${year}-${year + 1}` : `${season} ${year}`
}

/**
 * What to call a semester on screen. Names from `semesterName` are saved in
 * English and shown in the current language; other names are the user's own.
 */
export function semesterLabel(name: string): string {
  const match = /^(Winter|Spring|Summer) (\d{4}(?:-\d{4})?)$/.exec(name)
  return match ? t.semesterName(match[1] as Season, match[2]!) : name
}

/** Whether it has this name, in the language it is saved in or the one on screen. */
export const isSemesterCalled = (semester: Pick<Semester, 'name'>, name: string) =>
  [semester.name, semesterLabel(semester.name)].some(
    (own) => own.toLowerCase() === name.toLowerCase(),
  )

/** The generated choices for the "new semester" picker: 3 seasons × 3 years. */
export function generateSemesterOptions(now: Date): string[] {
  const currentYear = now.getFullYear()
  const years = [currentYear - 1, currentYear, currentYear + 1]
  const seasons: Season[] = ['Winter', 'Spring', 'Summer']
  return years.flatMap((year) => seasons.map((season) => semesterName(season, year)))
}

const TERM_CODES: Readonly<Record<Season, string>> = {
  Winter: '200',
  Spring: '201',
  Summer: '202',
}

/** The Technion catalog term: Spring 2027 is in the year that began in 2026, so '2026-201'. */
export function termCode(ref: SemesterRef): string {
  return `${ref.season === 'Winter' ? ref.year : ref.year - 1}-${TERM_CODES[ref.season]}`
}

/** A semester's catalog term, from its name when it isn't saved; null when neither tells. */
export function semesterTerm(semester: Pick<Semester, 'name' | 'term'>): string | null {
  if (semester.term) return semester.term
  const season = seasonOf(semester.name)
  const year = extractYear(semester.name)
  return season && year ? termCode({ season, year }) : null
}

/** Whether the weekly classes take place on this date. Unknown semester dates allow any date. */
export function hasClassesOn(
  semester: Pick<Semester, 'startDate' | 'endDate' | 'daysOff'>,
  ymd: string,
): boolean {
  if (semester.startDate && ymd < semester.startDate) return false
  if (semester.endDate && ymd > semester.endDate) return false
  return !semester.daysOff.includes(ymd)
}

export function createSemester(name: string, id: string): Semester {
  return semesterSchema.parse({ id, name })
}

/**
 * Chronological order of the seasons that share a year number. "Winter 2024"
 * runs from autumn 2024 into 2025, so it comes after Spring and Summer 2024.
 */
export const SEASON_ORDER: readonly Season[] = ['Spring', 'Summer', 'Winter']

export interface SemesterRef {
  season: Season
  year: number
}

/** Monotonic ordinal (year-major, season chronological) for range comparison. */
export function semesterOrdinal(ref: SemesterRef): number {
  return ref.year * 3 + SEASON_ORDER.indexOf(ref.season)
}

/**
 * The inclusive list of semesters from `start` to `end` in chronological order,
 * or `[]` when `start` is after `end`. Used to drive a multi-semester import.
 */
export function buildSemesterRange(start: SemesterRef, end: SemesterRef): SemesterRef[] {
  const endOrd = semesterOrdinal(end)
  const out: SemesterRef[] = []
  for (let ord = semesterOrdinal(start); ord <= endOrd; ord++) {
    out.push({ season: SEASON_ORDER[ord % 3]!, year: Math.floor(ord / 3) })
  }
  return out
}
