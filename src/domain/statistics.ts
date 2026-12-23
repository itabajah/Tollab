import { collectExams, type ExamNode } from './examMode'
import { gradeSummary, type PriorRecord } from './grades'
import { isOverdue } from './homework'
import type { Course, Semester } from './model'
import { sortSemesters } from './semester'
import { semesterMap } from './semesterMap'
import { semesterStudy } from './studyPlan'
import { addDays, formatYmd } from '@/lib/dates'

/** What the statistics page shows. Every part is empty until there is something to say. */

/** The average of each semester that has one, oldest first. */
export function semesterAverages(
  semesters: readonly Semester[],
): Array<{ semester: Semester; average: number }> {
  return sortSemesters(semesters)
    .reverse()
    .flatMap((semester) => {
      const { average } = gradeSummary(semester.courses)
      return average === null ? [] : [{ semester, average }]
    })
}

export interface GradePull {
  course: Course
  /** The average with this course minus the average without it. */
  effect: number
}

/** An effect that would be shown as 0. */
const NO_EFFECT = 0.05

/**
 * How much each course moves the average, from the one that raises it most to
 * the one that lowers it most. `courses` run from oldest to newest.
 */
export function gradePulls(courses: readonly Course[], prior: PriorRecord): GradePull[] {
  const { average } = gradeSummary(courses, prior)
  if (average === null) return []
  return courses
    .flatMap((course) => {
      if (course.grade.trim() === '') return []
      const without = gradeSummary(
        courses.filter((other) => other !== course),
        prior,
      ).average
      // An earlier grade of a repeated course doesn't count, so it moves nothing.
      if (without === null || Math.abs(average - without) < NO_EFFECT) return []
      return [{ course, effect: average - without }]
    })
    .sort((a, b) => b.effect - a.effect)
}

export interface CourseCount {
  course: Course
  done: number
  total: number
  /** Homework past its date; always 0 for recordings. */
  late: number
}

/** Homework of each course that has any, the course with the most left first. */
export function homeworkCounts(courses: readonly Course[], now: Date): CourseCount[] {
  return mostLeftFirst(
    courses.map((course) => ({
      course,
      done: course.homework.filter((hw) => hw.completed).length,
      total: course.homework.length,
      late: course.homework.filter((hw) => isOverdue(hw, now)).length,
    })),
  )
}

/** The same for its recordings. */
export function recordingCounts(courses: readonly Course[]): CourseCount[] {
  return mostLeftFirst(
    courses.map((course) => {
      const items = course.recordings.tabs.flatMap((tab) => tab.items)
      return {
        course,
        done: items.filter((item) => item.watched).length,
        total: items.length,
        late: 0,
      }
    }),
  )
}

const mostLeftFirst = (counts: CourseCount[]) =>
  counts.filter(({ total }) => total > 0).sort((a, b) => b.total - b.done - (a.total - a.done))

export interface WeekLoad {
  start: Date
  end: Date
  isNow: boolean
  /** Homework still to hand in, without what is already late. */
  homework: number
  exams: number
  /** The most homework of the weeks shown, when one week stands out. */
  busiest: boolean
}

const WEEKS_AHEAD = 8

/** This week and the next ones, up to the last that has homework or an exam. */
export function weeksAhead(semester: Semester, now: Date): WeekLoad[] {
  const today = formatYmd(now)
  const weeks = semesterMap(semester, now)
    .filter(({ start }) => formatYmd(addDays(start, 6)) >= today)
    .slice(0, WEEKS_AHEAD)
    .map(({ start, isNow, cells }) => ({
      start,
      end: addDays(start, 6),
      isNow,
      homework: cells.flatMap((c) => c.homework).filter(({ state }) => state === 'open').length,
      exams: cells.flatMap((c) => c.exams).filter(({ date }) => date >= today).length,
    }))
  while (weeks.length > 0 && weeks.at(-1)!.homework + weeks.at(-1)!.exams === 0) weeks.pop()

  const most = Math.max(0, ...weeks.map((week) => week.homework))
  const standsOut = most > 1 && weeks.filter((week) => week.homework === most).length === 1
  return weeks.map((week) => ({ ...week, busiest: standsOut && week.homework === most }))
}

export interface StudyHours {
  exam: ExamNode
  done: number
  planned: number
}

/** Hours planned and studied for each exam that has any, in the order of the exams. */
export function studyHours(semester: Semester, today: string): StudyHours[] {
  const { plan } = semesterStudy(semester, today)
  return collectExams(semester).flatMap((exam) => {
    const planned = plan.hours[exam.id] ?? 0
    const done = plan.sessions
      .filter((session) => session.done && session.examId === exam.id)
      .reduce((sum, session) => sum + session.hours, 0)
    return planned + done > 0 ? [{ exam, done, planned: Math.max(planned, done) }] : []
  })
}
