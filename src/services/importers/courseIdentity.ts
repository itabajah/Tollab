/**
 * Tells whether two sources mean the same course. Only a course number or the
 * whole name counts: many Technion names contain each other ("פיסיקה 1" and
 * "מעבדה לפיסיקה 1"), so part of a name proves nothing.
 */

/** "234247 - אלגוריתמים 1" → number "234247", name "אלגוריתמים 1". */
const NUMBER_PREFIX_RE = /^(\d{6,8})\s*[-–]\s*(.+)/

export interface CourseIdentity {
  number: string
  name: string
}

/** Moves a course number written at the start of the name into `number`. */
export function splitCourseNumber(course: CourseIdentity): CourseIdentity {
  if (course.number) return course
  const parts = NUMBER_PREFIX_RE.exec(course.name.trim())
  return parts?.[1] && parts[2] ? { number: parts[1], name: parts[2] } : course
}

/**
 * One spelling for every way a course number is written. The Technion widened
 * its 6-digit numbers to 8 by putting a zero before each half: 234247 became
 * 02340247. Spreadsheets also like to drop leading zeros.
 */
export function canonicalCourseNumber(value: string): string {
  const digits = value.replace(/\D/g, '')
  if (digits.length === 5 || digits.length === 6) {
    const old = digits.padStart(6, '0')
    return `0${old.slice(0, 3)}0${old.slice(3)}`
  }
  return digits.length === 7 ? `0${digits}` : digits
}

/** The name without differences in spacing, letter case or kind of quote mark. */
export function canonicalCourseName(value: string): string {
  return value
    .replace(/[׳‘’`]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** Numbers decide when both sides have one; otherwise the whole name must be equal. */
export function isSameCourse(a: CourseIdentity, b: CourseIdentity): boolean {
  const left = splitCourseNumber(a)
  const right = splitCourseNumber(b)
  const leftNumber = canonicalCourseNumber(left.number)
  const rightNumber = canonicalCourseNumber(right.number)
  if (leftNumber && rightNumber) return leftNumber === rightNumber
  const name = canonicalCourseName(left.name)
  return name !== '' && name === canonicalCourseName(right.name)
}
