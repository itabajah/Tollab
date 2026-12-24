import { appDataSchema, SUPPORTED_DATA_VERSION, type AppData } from './model'
import { compareIso, mergeAppData } from './merge3'
import { restoreDetails } from './restoreDetails'

/**
 * An older app that is still open somewhere saves over what this one saved. It
 * drops the fields it doesn't know, and items added since it last looked, without
 * meaning to. These functions tell what its user did from what it dropped.
 */

/**
 * What `old`, saved by an app of data version `version`, means as an edit of
 * `known`. Something missing from it is kept: a deletion made in the older app
 * can come back, which is better than losing what it never knew. Always gives the
 * same result for the same input, so it can run on every read.
 */
export function fromOlderApp(old: AppData, known: AppData, version: number): AppData {
  if (version >= SUPPORTED_DATA_VERSION) return old
  // Saved again without an edit, or from a tab or device that was left behind.
  if (compareIso(old.lastModified, known.lastModified) <= 0) return known
  return mergeAppData(
    known,
    known,
    restoreDetails(old, known, version),
    new Date(old.lastModified),
    { remoteDeletes: false },
  )
}

/** The same data as the oldest app would have saved it. */
function withoutDetails(data: AppData): AppData {
  return appDataSchema.parse({
    ...data,
    gradeGoal: undefined,
    settings: { ...data.settings, themeFromDevice: undefined },
    semesters: data.semesters.map((semester) => ({
      id: semester.id,
      name: semester.name,
      courses: semester.courses.map((course) => ({
        ...course,
        gradeType: undefined,
        midterms: undefined,
        homeworkGroups: undefined,
        homeworkMinExam: undefined,
        exams: { moedA: course.exams.moedA, moedB: course.exams.moedB },
        schedule: course.schedule.map(({ day, start, end }) => ({ day, start, end })),
        homework: course.homework.map((hw) => ({
          ...hw,
          dueTime: undefined,
          groupId: undefined,
          mark: undefined,
        })),
      })),
    })),
  })
}

/**
 * For data saved by this version on top of an older app's: puts back what is
 * `known` here and was dropped before that. What was entered since then wins.
 */
export function refillDetails(data: AppData, known: AppData, now: Date): AppData {
  const refilled = { ...restoreDetails(data, known, 3), lastModified: '' }
  return mergeAppData(withoutDetails(data), refilled, data, now, { remoteDeletes: false })
}
