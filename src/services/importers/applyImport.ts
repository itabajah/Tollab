/**
 * Applies parsed Cheesefork/ICS courses to AppData — port of the legacy
 * import-export.js processImportedData. Pure: returns a new AppData plus a
 * report of what was created or updated; the input is never mutated.
 */

import {
  courseSchema,
  VALIDATION_LIMITS,
  type AppData,
  type Course,
  type ScheduleSlot,
  type Semester,
  type Settings,
} from '@/domain/model'
import { createClass } from '@/domain/course'
import { mergeAppData } from '@/domain/merge3'
import { newId } from '@/domain/ids'
import { nextCourseColor } from '@/domain/colors'
import { createSemester } from '@/domain/semester'
import { isSameCourse, splitCourseNumber } from './courseIdentity'
import { translateSemesterName, type ImportedCourse, type ImportedSchedule } from './ics'

export interface ImportReport {
  createdSemester: boolean
  createdCourses: string[]
  updatedCourses: string[]
  /** Saved class times of imported courses that the new schedule doesn't have. */
  outdatedTimes: OutdatedTime[]
}

export interface OutdatedTime {
  courseId: string
  courseName: string
  slot: ScheduleSlot
}

function hasSlot(schedule: readonly ImportedSchedule[], slot: ImportedSchedule): boolean {
  return schedule.some((s) => s.day === slot.day && s.start === slot.start && s.end === slot.end)
}

/**
 * Fills empty exam dates and appends missing schedule slots. Returns the
 * merged copy, or null when nothing changed.
 */
function mergeImportedCourse(course: Course, imported: ImportedCourse): Course | null {
  let changed = false

  const exams = { ...course.exams }
  if (!exams.moedA && imported.exams.moedA) {
    exams.moedA = imported.exams.moedA
    changed = true
  }
  if (!exams.moedB && imported.exams.moedB) {
    exams.moedB = imported.exams.moedB
    changed = true
  }

  const schedule = [...course.schedule]
  for (const slot of imported.schedule) {
    if (!hasSlot(schedule, slot)) {
      schedule.push(createClass({ ...slot, source: 'import' }))
      changed = true
    }
  }

  return changed ? { ...course, exams, schedule } : null
}

/** Joins as many whole entries as fit; a big course can list dozens of lecturers. */
function joinWhole(entries: readonly string[], max: number): string {
  return entries.reduce((text, entry) => {
    const next = text ? `${text}, ${entry}` : entry
    return next.length <= max || !text ? next : text
  }, '')
}

function createImportedCourse(
  imported: ImportedCourse,
  existingColors: string[],
  settings: Settings,
): Course {
  const { number, name } = splitCourseNumber(imported)

  return courseSchema.parse({
    id: newId(),
    name,
    color: nextCourseColor(existingColors, settings),
    number,
    lecturer: joinWhole(imported.lecturers, VALIDATION_LIMITS.COURSE_DETAIL_MAX),
    location: joinWhole(imported.locations, VALIDATION_LIMITS.COURSE_DETAIL_MAX),
    schedule: imported.schedule.map((slot) => ({ ...slot, source: 'import' })),
    exams: imported.exams,
  })
}

/**
 * Imports courses into the semester named `semesterName` (Hebrew season names
 * are translated first, matching legacy; lookup is case-insensitive and the
 * semester is created when missing). Existing courses — matched by number or by
 * their whole name — get empty exam dates filled and missing schedule slots
 * added; the rest are created with the next palette color and schema
 * defaults. `lastModified` is set to `nowIso`.
 */
export function applyImportedCourses(
  data: AppData,
  semesterName: string,
  imported: ImportedCourse[],
  nowIso: string,
): { data: AppData; report: ImportReport; semesterId: string } {
  const targetName = translateSemesterName(semesterName)
  const existing = data.semesters.find((s) => s.name.toLowerCase() === targetName.toLowerCase())
  const semester = existing ?? createSemester(targetName, newId())

  const courses = [...semester.courses]
  const createdCourses: string[] = []
  const updatedCourses: string[] = []
  /** What the file says about each course that was there before, by course id. */
  const importedTimes = new Map<string, ImportedSchedule[]>()

  for (const importedCourse of imported) {
    const match = courses.find((c) => isSameCourse(c, importedCourse))
    if (match) {
      const times = importedTimes.get(match.id) ?? []
      importedTimes.set(match.id, [...times, ...importedCourse.schedule])
      const merged = mergeImportedCourse(match, importedCourse)
      if (merged) {
        courses[courses.indexOf(match)] = merged
        updatedCourses.push(merged.name)
      }
    } else {
      const course = createImportedCourse(
        importedCourse,
        courses.map((c) => c.color),
        data.settings,
      )
      courses.push(course)
      createdCourses.push(course.name)
    }
  }

  const outdatedTimes = semester.courses.flatMap((course) => {
    const times = importedTimes.get(course.id) ?? []
    if (times.length === 0) return []
    return course.schedule
      .filter((slot) => !hasSlot(times, slot))
      .map((slot) => ({ courseId: course.id, courseName: course.name, slot }))
  })

  // A re-import into an existing semester that created/updated nothing must
  // return the input `data` by reference (like runCatalogEnrichment does on a
  // no-op). Otherwise a fresh semester clone defeats reconcileImport's identity
  // check and a zero-change import silently reverts an edit that synced in while
  // the fetch was in flight. A brand-new semester is always a real change.
  if (existing && createdCourses.length === 0 && updatedCourses.length === 0) {
    return {
      data,
      report: { createdSemester: false, createdCourses, updatedCourses, outdatedTimes },
      semesterId: existing.id,
    }
  }

  const nextSemester: Semester = { ...semester, courses }
  const semesters = existing
    ? data.semesters.map((s) => (s.id === existing.id ? nextSemester : s))
    : [...data.semesters, nextSemester]

  return {
    data: { ...data, semesters, lastModified: nowIso },
    report: { createdSemester: !existing, createdCourses, updatedCourses, outdatedTimes },
    semesterId: semester.id,
  }
}

/**
 * Removes class times an import reported as outdated. A separate step, because
 * nothing in the saved data tells a class that moved from one the user typed in.
 */
export function removeOutdatedTimes(data: AppData, outdated: readonly OutdatedTime[]): AppData {
  const isOutdated = (courseId: string, slot: ScheduleSlot) =>
    outdated.some((o) => o.courseId === courseId && hasSlot([o.slot], slot))
  return {
    ...data,
    semesters: data.semesters.map((semester) => ({
      ...semester,
      courses: semester.courses.map((course) => ({
        ...course,
        schedule: course.schedule.filter((slot) => !isOutdated(course.id, slot)),
      })),
    })),
  }
}

/**
 * Re-applies the result of an import onto the latest store data.
 *
 * A fetch (ICS / catalog / batch) can take seconds, during which the user keeps
 * editing and a cloud-sync update may land. The import worked on `snapshot`, so
 * only what it changed there is carried over to `fresh`; everything that changed
 * meanwhile, in the imported semester too, stays.
 */
export function reconcileImport(
  fresh: AppData,
  snapshot: AppData,
  imported: AppData,
  now: Date,
): AppData {
  if (imported === snapshot) return fresh
  if (fresh === snapshot) return imported
  return mergeAppData(snapshot, fresh, imported, now)
}
