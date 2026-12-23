import type { Semester } from './model'
import { collectExams, getExamWindow } from './examMode'
import {
  extractYear,
  generateSemesterOptions,
  seasonOf,
  sortSemesters,
  type Season,
} from './semester'
import { daysUntil, formatYmd } from '@/lib/dates'

/** Where a semester is: not begun, weekly classes, studying for and taking exams, or done. */
export type SemesterPhase = 'before' | 'classes' | 'exams' | 'over'

/** Exams that aren't entered yet are expected within this many days after classes end. */
const EXAMS_WITHOUT_DATES_DAYS = 60

/** [from, to] as month and day; winter ends in the year after it starts. */
const SEASON_BOUNDS: Record<Season, [from: [number, number], to: [number, number]]> = {
  Winter: [
    [10, 1],
    [3, 31],
  ],
  Spring: [
    [3, 1],
    [8, 31],
  ],
  Summer: [
    [7, 15],
    [10, 31],
  ],
}

/**
 * Judges by the name alone. The bounds are wide, because the Technion moves its
 * dates, so they only rule out a semester that is clearly over or not close yet.
 * A name without a season and a year says nothing, and counts as running.
 */
function phaseByName(name: string, now: Date): 'before' | 'running' | 'over' {
  const season = seasonOf(name)
  const year = extractYear(name)
  if (season === null || year === 0) return 'running'
  const [from, to] = SEASON_BOUNDS[season]
  if (now < new Date(year, from[0] - 1, from[1])) return 'before'
  const endYear = season === 'Winter' ? year + 1 : year
  return now < new Date(endYear, to[0] - 1, to[1] + 1) ? 'running' : 'over'
}

/**
 * The one answer to "what part of the semester is it?". Saved dates decide where
 * there are any; otherwise the exams and the semester's name do.
 */
export function semesterPhase(semester: Semester, now: Date): SemesterPhase {
  const { startDate, endDate, name } = semester
  const today = formatYmd(now)
  const byName = phaseByName(name, now)
  if (startDate ? today < startDate : byName === 'before') return 'before'

  const exams = getExamWindow(collectExams(semester))
  if (endDate) {
    if (today <= endDate) return 'classes'
    // An exam plan that ends before the classes do holds only midterms.
    if (exams && exams.last > endDate) return today <= exams.last ? 'exams' : 'over'
    return -(daysUntil(endDate, now) ?? 0) <= EXAMS_WITHOUT_DATES_DAYS ? 'exams' : 'over'
  }
  if (exams && today >= exams.first && today <= exams.last) return 'exams'
  return byName === 'over' ? 'over' : 'classes'
}

/** The generated choice a new semester most likely is: the one that began last. */
export function currentSemesterOption(now: Date): string | undefined {
  return sortSemesters(
    generateSemesterOptions(now)
      .filter((name) => phaseByName(name, now) === 'running')
      .map((name) => ({ name })),
  )[0]?.name
}
