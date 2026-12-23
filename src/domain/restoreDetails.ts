import type { AppData, Course, ScheduleSlot, Semester } from './model'

/** Data version that added class details, exam times, due times and semester dates. */
const DETAILS_DATA_VERSION = 4

/** Data version that added grade types, midterms, study plans and the grade goal. */
const PLANNING_DATA_VERSION = 5

/** Data version that added Moodle's deadlines and following the device's light or dark mode. */
const MOODLE_AND_THEME_DATA_VERSION = 6

/** Data version that added homework groups and marks. */
const HOMEWORK_GROUPS_DATA_VERSION = 7

const byId = <T extends { id: string }>(items: readonly T[]) =>
  new Map(items.map((item) => [item.id, item]))

function restoreClasses(old: ScheduleSlot[], known: readonly ScheduleSlot[]): ScheduleSlot[] {
  const left = [...known]
  const taken = new Set<string>()
  return old.map((slot) => {
    // Older apps save no ids. One that isn't made from the time is this version's.
    if (!slot.id.startsWith(`${slot.day}-${slot.start}-${slot.end}`)) return slot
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
    // An open tab that never saw the exam entered saves it as empty.
    exams[moed] ||= known.exams[moed]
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

function restoreDeviceTheme(old: AppData, known: AppData): AppData {
  // A theme picked in the older app is a choice against following the device.
  if (old.settings.theme !== known.settings.theme) return old
  const { themeFromDevice } = known.settings
  return { ...old, settings: { ...old.settings, themeFromDevice } }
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

function restoreHomeworkGroups(old: AppData, known: AppData): AppData {
  const semesters = byId(known.semesters)
  return {
    ...old,
    semesters: old.semesters.map((semester) => {
      const courses = byId(semesters.get(semester.id)?.courses ?? [])
      return {
        ...semester,
        courses: semester.courses.map((course) => {
          const match = courses.get(course.id)
          if (!match) return course
          const { homeworkGroups, homeworkMinExam } = match
          const homework = byId(match.homework)
          return {
            ...course,
            homeworkGroups,
            homeworkMinExam,
            homework: course.homework.map((hw) => {
              const { groupId, mark } = homework.get(hw.id) ?? hw
              return { ...hw, groupId, mark }
            }),
          }
        }),
      }
    }),
  }
}

/**
 * An older app drops the fields it doesn't know when it saves. That is not an
 * edit, so put back what was `known` before it, for everything the old app left
 * as it was. `version` is the data version of the app that saved `old`.
 */
export function restoreDetails(old: AppData, known: AppData, version: number): AppData {
  if (version >= HOMEWORK_GROUPS_DATA_VERSION) return old
  const grouped = restoreHomeworkGroups(old, known)
  if (version >= MOODLE_AND_THEME_DATA_VERSION) return grouped
  const recent = restoreDeviceTheme(restoreMoodle(grouped, known), known)
  if (version >= PLANNING_DATA_VERSION) return recent
  const restored = restorePlanning(recent, known)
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
