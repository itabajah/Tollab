import type { AppData, Course, ScheduleSlot, Semester } from './model'

/** Data version that added class details, exam times, due times and semester dates. */
const DETAILS_DATA_VERSION = 4

/** Data version that added grade types, midterms, study plans and the grade goal. */
const PLANNING_DATA_VERSION = 5

/** Data version that added what Moodle said about its deadlines. */
const MOODLE_DATA_VERSION = 6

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

function restorePlanning(old: AppData, known: AppData): AppData {
  const semesters = byId(known.semesters)
  return {
    ...old,
    gradeGoal: known.gradeGoal,
    semesters: old.semesters.map((semester) => {
      const match = semesters.get(semester.id)
      if (!match) return semester
      const courses = byId(match.courses)
      return {
        ...semester,
        studyPlan: match.studyPlan,
        courses: semester.courses.map((course) => {
          const { gradeType, midterms } = courses.get(course.id) ?? course
          return { ...course, gradeType, midterms }
        }),
      }
    }),
  }
}

function restoreMoodle(old: AppData, known: AppData): AppData {
  const semesters = byId(known.semesters)
  return {
    ...old,
    semesters: old.semesters.map((semester) => {
      const { moodleItems } = semesters.get(semester.id) ?? semester
      return { ...semester, moodleItems }
    }),
  }
}

/**
 * An older app drops the fields it doesn't know when it saves. That is not an
 * edit, so put back what was `known` before it, for everything the old app left
 * as it was. `version` is the data version of the app that saved `old`.
 */
export function restoreDetails(old: AppData, known: AppData, version: number): AppData {
  if (version >= MOODLE_DATA_VERSION) return old
  const withMoodle = restoreMoodle(old, known)
  if (version >= PLANNING_DATA_VERSION) return withMoodle
  const restored = restorePlanning(withMoodle, known)
  if (version >= DETAILS_DATA_VERSION) return restored
  const semesters = byId(known.semesters)
  return {
    ...restored,
    semesters: restored.semesters.map((semester) => {
      const match = semesters.get(semester.id)
      return match ? restoreSemester(semester, match) : semester
    }),
  }
}
