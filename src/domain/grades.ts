/**
 * Technion grade averages.
 *
 * Rules, from the Technion undergraduate regulations (2021-22 catalogue,
 * sections 2.3.1 and 3.1.3): the average is weighted by credit points, a failing
 * grade (below 55) counts in the average but earns no points, a pass/fail grade
 * does not affect the average, and the last grade of a repeated course is the
 * one that counts, even when it is lower.
 */

export const PASSING_GRADE = 55

export interface GradedCourse {
  number: string
  /** Credit points as stored, e.g. '3.5'. */
  points: string
  /** Final grade as stored, '' when there is none yet. */
  grade: string
  gradeType: 'numeric' | 'passFail' | 'excluded'
}

/** Credits and average earned before the semesters stored in Tollab. */
export interface PriorRecord {
  points: number
  average: number
}

export interface GradeSummary {
  /** Unrounded weighted average, or null when nothing counts yet. */
  average: number | null
  /** Credit points behind the average, failed courses included. */
  countedPoints: number
  /** Credit points of the passed courses that count in the average. */
  earnedPoints: number
}

export type TargetResult =
  | { status: 'possible'; needed: number; openPoints: number }
  /** Every outcome (or the final average, when nothing is open) meets the target. */
  | { status: 'reached' }
  /** Even 100 in every ungraded course falls short. */
  | { status: 'impossible' }
  | { status: 'empty' }

function parseNumber(value: string): number | null {
  const text = value.trim()
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null
}

/**
 * One key for every spelling of a course number. The 2024 numbering turned the
 * six-digit AAABBB into 0AAA0BBB, and either form may be stored.
 */
function courseKey(number: string): string {
  const digits = number.replace(/\D/g, '')
  if (digits.length === 6) return `0${digits.slice(0, 3)}0${digits.slice(3)}`
  return digits.padStart(8, '0')
}

interface Attempt {
  points: number
  grade: number | null
}

/** Attempts that count, one per course. `courses` run from oldest to newest. */
function countedAttempts(courses: readonly GradedCourse[], openReplaces: boolean): Attempt[] {
  const byNumber = new Map<string, Attempt>()
  const unnumbered: Attempt[] = []

  for (const course of courses) {
    if (course.gradeType !== 'numeric') continue
    const points = parseNumber(course.points)
    if (points === null || points === 0) continue
    const parsed = parseNumber(course.grade)
    const hasText = course.grade.trim() !== ''
    if (hasText && (parsed === null || parsed > 100)) continue
    const attempt: Attempt = { points, grade: parsed }

    if (!/\d/.test(course.number)) {
      unnumbered.push(attempt)
      continue
    }
    const key = courseKey(course.number)
    if (attempt.grade === null && !openReplaces && byNumber.has(key)) continue
    byNumber.set(key, attempt)
  }
  return [...byNumber.values(), ...unnumbered]
}

function totals(attempts: readonly Attempt[], prior: PriorRecord | undefined) {
  let points = prior?.points ?? 0
  let sum = points * (prior?.average ?? 0)
  let open = 0
  for (const attempt of attempts) {
    if (attempt.grade === null) {
      open += attempt.points
    } else {
      points += attempt.points
      sum += attempt.points * attempt.grade
    }
  }
  return { points, sum, open }
}

/** The average so far. `courses` run from the oldest semester to the newest. */
export function gradeSummary(courses: readonly GradedCourse[], prior?: PriorRecord): GradeSummary {
  const attempts = countedAttempts(courses, false)
  const { points, sum } = totals(attempts, prior)
  const earned = attempts
    .filter((a) => a.grade !== null && a.grade >= PASSING_GRADE)
    .reduce((total, a) => total + a.points, prior?.points ?? 0)
  return {
    average: points > 0 ? sum / points : null,
    countedPoints: points,
    earnedPoints: earned,
  }
}

/**
 * The average grade needed over all ungraded courses to finish at `target`,
 * rounded up to one decimal. A course being repeated counts as ungraded, since
 * its new grade will replace the old one.
 */
export function neededForTarget(
  courses: readonly GradedCourse[],
  target: number,
  prior?: PriorRecord,
): TargetResult {
  const { points, sum, open } = totals(countedAttempts(courses, true), prior)
  if (points + open === 0) return { status: 'empty' }
  if (open === 0) return { status: sum / points >= target ? 'reached' : 'impossible' }

  const exact = (target * (points + open) - sum) / open
  // Drop floating point noise before rounding up, or 85.1 could become 85.2.
  const needed = Math.ceil(Number((exact * 10).toFixed(6))) / 10
  if (needed <= 0) return { status: 'reached' }
  if (needed > 100) return { status: 'impossible' }
  return { status: 'possible', needed, openPoints: open }
}
