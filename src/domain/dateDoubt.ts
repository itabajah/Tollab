import type { AssistantChange } from './assistant'
import { examNodeId } from './ids'
import type { Semester } from './model'
import { addDays, formatYmd, parseYmd } from '@/lib/dates'

/**
 * Why a date looks wrong. A date read from a file can be misread, so the student
 * is told what to look at before it is saved.
 * - `weekday`: the day of the week written next to it is another one
 * - `outside`: before the semester, or long after it
 * - `inClasses`: a final while there are still classes
 * - `order`: moed B isn't after moed A
 */
export type DateDoubt = 'weekday' | 'past' | 'outside' | 'saturday' | 'inClasses' | 'order'

export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

/** Homework is still handed in for a while after the last class, and moed B is late. */
const HOMEWORK_AFTER_DAYS = 14
const EXAM_AFTER_DAYS = 100
/** Without saved semester dates, a semester and its exams are shorter than this. */
const FAR_DAYS = 240

const daysLater = (ymd: string, days: number) => formatYmd(addDays(parseYmd(ymd)!, days))

/** The first thing that looks wrong about the date of a change, or null. */
export function dateDoubt(
  semester: Semester,
  change: AssistantChange,
  now: Date,
): DateDoubt | null {
  if (
    change.type !== 'add_homework' &&
    change.type !== 'edit_homework' &&
    change.type !== 'exam_date'
  )
    return null
  const date = change.type === 'exam_date' ? change.date : change.due_date
  const day = date ? parseYmd(date) : null
  if (!date || !day) return null

  if (change.written_day && change.written_day !== DAY_NAMES[day.getDay()]) return 'weekday'
  const today = formatYmd(now)
  if (date < today) return 'past'

  const isExam = change.type === 'exam_date'
  const { startDate, endDate } = semester
  if (startDate && date < startDate) return 'outside'
  const last = parseYmd(endDate)
    ? daysLater(endDate, isExam ? EXAM_AFTER_DAYS : HOMEWORK_AFTER_DAYS)
    : daysLater(today, FAR_DAYS)
  if (date > last) return 'outside'
  if (!isExam) return null

  if (day.getDay() === 6) return 'saturday'
  const course = semester.courses.find(({ id }) => id === change.course)
  const moed = (['A', 'B'] as const).find(
    (name) => change.exam === name || change.exam === examNodeId(change.course, name),
  )
  if (!course || !moed) return null
  if (endDate && date <= endDate) return 'inClasses'
  const { moedA, moedB } = course.exams
  if (moed === 'B' ? moedA && date <= moedA : moedB && date >= moedB) return 'order'
  return null
}
