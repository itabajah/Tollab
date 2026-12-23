import type { AppData, Course, ScheduleSlot, Semester } from './model'

/** Data version that added class details, exam times, due times and semester dates. */
export const DETAILS_DATA_VERSION = 4

const byId = <T extends { id: string }>(items: readonly T[]) =>
  new Map(items.map((item) => [item.id, item]))

function restoreClasses(old: ScheduleSlot[], known: readonly ScheduleSlot[]): ScheduleSlot[] {
  const left = [...known]
  const taken = new Set<string>()
  return old.map((slot) => {
    const at = left.findIndex(
      (k) => k.day === slot.day && k.start === slot.start && k.end === slot.end,
    )
    const match = at === -1 ? slot : left.splice(at, 1)[0]!
    if (taken.has(match.id)) return slot
    taken.add(match.id)
    return match
  })
}

function restoreCourse(old: Course, known: Course): Course {
  const homework = byId(known.homework)
  const exams = { ...old.exams }
  for (const moed of ['moedA', 'moedB'] as const) {
    if (exams[moed] !== known.exams[moed]) continue
    exams[`${moed}Start`] = known.exams[`${moed}Start`]
    exams[`${moed}End`] = known.exams[`${moed}End`]
  }
  return {
    ...old,
    exams,
    schedule: restoreClasses(old.schedule, known.schedule),
    homework: old.homework.map((hw) => {
      const match = homework.get(hw.id)
      return match && match.dueDate === hw.dueDate ? { ...hw, dueTime: match.dueTime } : hw
    }),
  }
}

function restoreSemester(old: Semester, known: Semester): Semester {
  const courses = byId(known.courses)
  const { startDate, endDate, daysOff, term } = known
  return {
    ...old,
    startDate,
    endDate,
    daysOff,
    term,
    courses: old.courses.map((course) => {
      const match = courses.get(course.id)
      return match ? restoreCourse(course, match) : course
    }),
  }
}

/**
 * An app from before {@link DETAILS_DATA_VERSION} drops the fields it doesn't
 * know when it saves. That is not an edit, so put back what was `known` before
 * it, for everything the old app left as it was.
 */
export function restoreDetails(old: AppData, known: AppData): AppData {
  const semesters = byId(known.semesters)
  return {
    ...old,
    semesters: old.semesters.map((semester) => {
      const match = semesters.get(semester.id)
      return match ? restoreSemester(semester, match) : semester
    }),
  }
}
