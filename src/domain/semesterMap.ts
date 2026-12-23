import type { Course, Homework, Semester } from '@/domain/model'
import { collectExams, type ExamNode } from '@/domain/examMode'
import { isOverdue } from '@/domain/homework'
import { addDays, daysBetween, formatYmd, parseYmd, weekRangeFor } from '@/lib/dates'

/** The semester as weeks by courses: which homework is done, open or late, then the exams. */

export interface MapHomework {
  homework: Homework
  state: 'done' | 'open' | 'late'
}

export interface MapCell {
  homework: MapHomework[]
  exams: ExamNode[]
}

export interface MapWeek {
  /** The Sunday it starts on. */
  start: Date
  /** 1 for the first week of classes; null when unknown or after classes end. */
  number: number | null
  isNow: boolean
  /** One cell per course, in the semester's order, then one for exams without a course. */
  cells: MapCell[]
}

/** A wrong year in one date must not draw hundreds of weeks. */
const MAX_WEEKS = 40

const weekStart = (date: Date) => weekRangeFor(date).start
const weeksBetween = (a: Date, b: Date) => Math.round(daysBetween(weekStart(a), weekStart(b)) / 7)

/** Which week of classes this is, and of how many. Null without a start date or outside it. */
export function semesterWeek(
  semester: Pick<Semester, 'startDate' | 'endDate'>,
  date: Date,
): { number: number; of: number | null } | null {
  const start = parseYmd(semester.startDate)
  if (!start) return null
  const end = parseYmd(semester.endDate)
  const number = weeksBetween(start, date) + 1
  const of = end ? weeksBetween(start, end) + 1 : null
  return number < 1 || (of !== null && number > of) ? null : { number, of }
}

export function semesterMap(semester: Semester, now: Date): MapWeek[] {
  const exams = collectExams(semester)
  const homeworkDates = semester.courses.flatMap((c) => c.homework.map((hw) => hw.dueDate))
  const dates = [
    semester.startDate,
    semester.endDate,
    ...homeworkDates,
    ...exams.map((exam) => exam.date),
  ].flatMap((ymd) => parseYmd(ymd) ?? [])
  if (dates.length === 0) return []

  const sorted = dates.sort((a, b) => a.getTime() - b.getTime())
  const first = weekStart(parseYmd(semester.startDate) ?? sorted[0]!)
  const last = sorted[sorted.length - 1]!
  const count = Math.min(weeksBetween(first, last) + 1, MAX_WEEKS)
  const weekOf = (ymd: string) => {
    const date = parseYmd(ymd)
    return date ? weeksBetween(first, date) : -1
  }

  const cell = (week: number, course: Course | null): MapCell => ({
    homework: (course?.homework ?? [])
      .filter((hw) => weekOf(hw.dueDate) === week)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((homework) => ({
        homework,
        state: homework.completed ? 'done' : isOverdue(homework, now) ? 'late' : 'open',
      })),
    exams: exams.filter(
      (exam) => exam.courseId === (course?.id ?? null) && weekOf(exam.date) === week,
    ),
  })

  return Array.from({ length: count }, (_, week) => {
    const start = addDays(first, week * 7)
    // A semester can start midweek, so its first day decides for the first week.
    const inWeek = week === 0 ? (parseYmd(semester.startDate) ?? start) : start
    return {
      start,
      number: semesterWeek(semester, inWeek)?.number ?? null,
      isNow: formatYmd(start) === formatYmd(weekStart(now)),
      cells: [...semester.courses, null].map((course) => cell(week, course)),
    }
  })
}
