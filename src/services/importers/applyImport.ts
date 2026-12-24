import {
  courseSchema,
  semesterSchema,
  VALIDATION_LIMITS,
  type AppData,
  type Course,
  type ExamDates,
  type Midterm,
  type ScheduleSlot,
  type Semester,
  type Settings,
} from '@/domain/model'
import { withExamDates } from '@/domain/course'
import { newId } from '@/domain/ids'
import { nextCourseColor } from '@/domain/colors'
import { createSemester, semesterTerm } from '@/domain/semester'
import { deepEqual } from '@/lib/deepEqual'
import { sharedClasses, type CatalogEntry } from './catalog'
import {
  canonicalCourseName,
  canonicalCourseNumber,
  isSameCourse,
  splitCourseNumber,
} from '@/domain/courseIdentity'
import type { ImportedClass } from './ics'
import type { ImportedCourse, ImportedSemester } from './readImport'

/**
 * The writing half of an import, and its preview. applyImport is pure: the
 * preview runs it on the data on screen and shows the report, and saving runs it
 * again on whatever the data is by then, so both always agree on the rules.
 */

/** What the user decided in the preview. Everything has a safe default. */
export interface ImportChoices {
  /** Whether to import a course, by course key. Default: whether it looks like a course. */
  include?: Readonly<Record<string, boolean>>
  /** The catalog number of a course whose name several courses share, by course key. */
  numbers?: Readonly<Record<string, string>>
  /** Answers to the questions in the report, by question id. */
  answers?: Readonly<Record<string, boolean>>
}

export type ImportQuestion =
  /** A saved class the import doesn't have, and that the user may have typed in. */
  | { id: string; kind: 'removeClass'; answer: boolean; slot: ScheduleSlot }
  /** The saved exam date differs from the published one. */
  | {
      id: string
      kind: 'moveExam'
      answer: boolean
      moed: 'A' | 'B'
      from: string
      to: string
    }
  /** The saved exam date is not of this semester, and the Technion lists none. */
  | { id: string; kind: 'removeExam'; answer: boolean; moed: 'A' | 'B'; date: string }
  /** `moveExam` for a midterm. */
  | {
      id: string
      kind: 'moveMidterm'
      answer: boolean
      moed: Midterm['moed']
      from: string
      to: string
    }

export interface CourseReport {
  key: string
  name: string
  /** '' while it is unknown. */
  number: string
  status: 'new' | 'updated' | 'unchanged' | 'skipped'
  addedClasses: ScheduleSlot[]
  /** Classes whose day, time or place changed. */
  changedClasses: Array<{ from: ScheduleSlot; to: ScheduleSlot }>
  removedClasses: ScheduleSlot[]
  /** Exam dates filled in where there were none. */
  addedExams: Array<{ moed: 'A' | 'B'; date: string }>
  /** Midterms the course didn't have. */
  addedMidterms: Midterm[]
  questions: ImportQuestion[]
  /** The courses that share its name, while it isn't certain which one it is. */
  candidates: Array<{ number: string; name: string; faculty: string }>
}

export interface SemesterReport {
  semesterId: string
  name: string
  created: boolean
  datesChanged: boolean
  /** The semester's dates as they will be. */
  dates: Pick<Semester, 'startDate' | 'endDate' | 'daysOff'>
  courses: CourseReport[]
}

const MOEDS = ['A', 'B'] as const

/** Joins as many whole entries as fit; a big course can list dozens of lecturers. */
function joinWhole(entries: readonly string[], max: number): string {
  return [...new Set(entries.filter(Boolean))].reduce((text, entry) => {
    const next = text ? `${text}, ${entry}` : entry
    return next.length <= max || !text ? next : text
  }, '')
}

const sameTime = (a: ImportedClass, b: ImportedClass) =>
  a.day === b.day && a.start === b.start && a.end === b.end

const sameLesson = (a: ImportedClass, b: ImportedClass) =>
  a.type === b.type && a.number === b.number && a.title === b.title

/** The same on every device, so two that import the same file end up with one class. */
const importedId = (c: ImportedClass) =>
  [c.type === 'other' ? c.title || c.type : c.type, c.number || `${c.day}-${c.start}`].join('-')

interface ClassChanges {
  schedule: ScheduleSlot[]
  added: ScheduleSlot[]
  changed: Array<{ from: ScheduleSlot; to: ScheduleSlot }>
  removed: ScheduleSlot[]
  /** Classes the user may have added, that the import doesn't have. */
  unlisted: ScheduleSlot[]
}

function mergeClasses(saved: readonly ScheduleSlot[], imported: ImportedClass[]): ClassChanges {
  // An exam can be all a file knows about a course; that says nothing of its classes.
  if (imported.length === 0) {
    return { schedule: [...saved], added: [], changed: [], removed: [], unlisted: [] }
  }
  const left = new Set(saved)
  const pairs = new Map<ScheduleSlot, ImportedClass>()
  const unmatched = new Set(imported)
  /** Pairs up what fits best first, each class once. */
  const pair = (fits: (slot: ScheduleSlot, c: ImportedClass) => boolean) => {
    for (const c of unmatched) {
      const slot = [...left].find((s) => fits(s, c))
      if (!slot) continue
      pairs.set(slot, c)
      left.delete(slot)
      unmatched.delete(c)
    }
  }
  pair((slot, c) => sameTime(slot, c) && sameLesson(slot, c))
  // Saved before class types existed, or typed in by hand.
  pair((slot, c) => sameTime(slot, c) && slot.type === 'other' && !slot.title)
  pair((slot, c) => sameTime(slot, c) && slot.source === 'manual')
  // Moved to another time, or another group took the same time.
  pair((slot, c) => slot.source === 'import' && c.number !== '' && sameLesson(slot, c))
  pair((slot, c) => slot.source === 'import' && sameTime(slot, c))

  const changed: ClassChanges['changed'] = []
  const removed: ScheduleSlot[] = []
  const unlisted: ScheduleSlot[] = []
  const schedule = saved.flatMap((slot) => {
    const c = pairs.get(slot)
    if (c) {
      const next: ScheduleSlot = {
        ...slot,
        ...c,
        room: c.room || slot.room,
        lecturer: c.lecturer || slot.lecturer,
        source: 'import',
      }
      if (!sameTime(slot, next) || (slot.room && slot.room !== next.room)) {
        changed.push({ from: slot, to: next })
      }
      return [next]
    }
    if (slot.source === 'import') {
      removed.push(slot)
      return []
    }
    unlisted.push(slot)
    return [slot]
  })
  const added = [...unmatched].map((c): ScheduleSlot => ({
    ...c,
    id: importedId(c),
    group: c.group ?? '',
    source: 'import',
  }))
  return { schedule: [...schedule, ...added], added, changed, removed, unlisted }
}

/** The published exam dates: the catalog's own, else what the calendar says. */
function publishedExams(imported: ImportedCourse, entry: CatalogEntry | undefined): ExamDates {
  const exams = { ...imported.exams }
  for (const moed of MOEDS) {
    if (!entry?.exams[`moed${moed}`]) continue
    exams[`moed${moed}`] = entry.exams[`moed${moed}`]
    exams[`moed${moed}Start`] = entry.exams[`moed${moed}Start`]
    exams[`moed${moed}End`] = entry.exams[`moed${moed}End`]
  }
  return exams
}

/**
 * The published midterms, with ids that are the same on every device. A sitting
 * only some students may take counts when there is no other.
 */
function publishedMidterms(entry: CatalogEntry | undefined): Midterm[] {
  const all = entry?.midterms ?? []
  const open = all.filter((m) => !m.note.includes('בלבד'))
  const seen = new Map<string, number>()
  return (open.length > 0 ? open : all).map((midterm) => {
    const n = (seen.get(midterm.moed) ?? 0) + 1
    seen.set(midterm.moed, n)
    return { id: n === 1 ? midterm.moed : `${midterm.moed}${n}`, ...midterm }
  })
}

const hasNumber = (course: Course, number: string) =>
  number !== '' && canonicalCourseNumber(course.number) === canonicalCourseNumber(number)

/**
 * The saved course an import is about. The name comes before the number, which
 * may be another course's: Tollab used to guess it from the name.
 */
function findSaved(
  imported: ImportedCourse,
  { courses }: Semester,
  others: readonly ImportedCourse[],
): Course | undefined {
  const numbers = [imported.number, ...imported.matches.map((entry) => entry.number)]
  const byNumber = courses.filter((c) => numbers.some((number) => hasNumber(c, number)))
  const byName = courses.filter((c) => isSameCourse(c, imported))
  return (
    courses.find((c) => c.id === imported.key) ??
    byNumber.find((c) => byName.includes(c)) ??
    byName[0] ??
    // Renamed by the user, unless the import has a course of that name as well.
    byNumber.find((c) => !others.some((other) => isSameCourse(c, { ...other, number: '' })))
  )
}

/**
 * Whether the user has to say which course it is. The number of a saved course
 * doesn't answer that, because it may be there by mistake.
 */
function isOpen({ matches, lookalikes = [], number }: ImportedCourse, saved: Course | undefined) {
  const [only] = matches
  if (matches.length !== 1 || !only) return matches.length > 1
  return (
    number === '' &&
    saved !== undefined &&
    lookalikes.some((entry) => entry.number === only.number) &&
    canonicalCourseName(only.name) !== canonicalCourseName(splitCourseNumber(saved).name) &&
    sharedClasses(only, saved.schedule) === 0
  )
}

const CATALOG_DETAILS = ['points', 'lecturer', 'faculty', 'syllabus'] as const

/**
 * The saved course without what Tollab once filled in from another course: its
 * number, and the details that are still exactly that course's.
 */
function withoutMistake(
  course: Course,
  entry: CatalogEntry | undefined,
  { key, number, lookalikes = [] }: ImportedCourse,
  choices: ImportChoices,
): Course {
  if (!entry || !course.number || hasNumber(course, entry.number)) return course
  const mistaken = lookalikes.find((other) => hasNumber(course, other.number))
  if (!mistaken && !number && !choices.numbers?.[key]) return course
  const next = { ...course, number: '' }
  if (!mistaken) return next
  for (const detail of CATALOG_DETAILS) {
    // Saving cuts what is too long, so the comparison has to do it as well.
    const filledIn = courseSchema.shape[detail].parse(mistaken[detail])
    if (course[detail] === filledIn) next[detail] = ''
  }
  return next
}

function applyCourse(
  imported: ImportedCourse,
  semester: Semester,
  settings: Settings,
  choices: ImportChoices,
  others: readonly ImportedCourse[],
): { report: CourseReport; course: Course | null } {
  const saved = findSaved(imported, semester, others)
  const open = isOpen(imported, saved)
  const entry = open
    ? imported.matches.find((e) => e.number === choices.numbers?.[imported.key])
    : imported.matches[0]
  const number = imported.number || entry?.number || ''
  const report: CourseReport = {
    key: imported.key,
    name: imported.name,
    number,
    status: 'skipped',
    addedClasses: [],
    changedClasses: [],
    removedClasses: [],
    addedExams: [],
    addedMidterms: [],
    questions: [],
    candidates: open
      ? imported.matches.map(({ number, name, faculty }) => ({ number, name, faculty }))
      : [],
  }
  if (!(choices.include?.[imported.key] ?? imported.isCourse)) return { report, course: null }

  const lectures = imported.classes.filter((c) => c.type === 'lecture')
  const lecturers = (lectures.length > 0 ? lectures : imported.classes).map((c) => c.lecturer)
  const rooms = new Set(imported.classes.map((c) => c.room))
  const base: Course =
    (saved && withoutMistake(saved, entry, imported, choices)) ??
    courseSchema.parse({
      id: newId(),
      name: imported.name,
      color: nextCourseColor(
        semester.courses.map((c) => c.color),
        settings,
      ),
      lecturer: joinWhole(lecturers, VALIDATION_LIMITS.COURSE_DETAIL_MAX),
      // Each class has its own room; the course has one only when they agree.
      location: rooms.size === 1 ? [...rooms][0] : '',
    })

  const classes = mergeClasses(base.schedule, imported.classes)
  const ask = (question: ImportQuestion): boolean => {
    const answer = choices.answers?.[question.id] ?? question.answer
    report.questions.push({ ...question, answer })
    return answer
  }
  const dropped = classes.unlisted.filter((slot) =>
    ask({ id: `${base.id}:${slot.id}`, kind: 'removeClass', answer: false, slot }),
  )

  const published = publishedExams(imported, entry)
  let exams = base.exams
  for (const moed of MOEDS) {
    const key = `moed${moed}` as const
    const [from, to] = [exams[key], published[key]]
    if (!to) {
      const stray = entry && from && imported.strayExams?.find(({ date }) => date === from)
      if (!stray) continue
      const id = `${base.id}:${key}:remove:${from}`
      if (ask({ id, kind: 'removeExam', answer: stray.certain, moed, date: from }))
        exams = withExamDates(exams, { ...exams, [key]: '' })
      continue
    }
    if (!from) report.addedExams.push({ moed, date: to })
    else if (
      from !== to &&
      !ask({ id: `${base.id}:${key}:${to}`, kind: 'moveExam', answer: true, moed, from, to })
    ) {
      continue
    }
    exams = {
      ...withExamDates(exams, { ...exams, [key]: to }),
      ...(published[`${key}Start`] && {
        [`${key}Start`]: published[`${key}Start`],
        [`${key}End`]: published[`${key}End`],
      }),
    }
  }

  const midterms = [...base.midterms]
  for (const midterm of publishedMidterms(entry)) {
    const at = midterms.findIndex(
      (m) => m.id === midterm.id || (m.moed === midterm.moed && m.date === midterm.date),
    )
    const known = midterms[at]
    if (!known) {
      midterms.push(midterm)
      report.addedMidterms.push(midterm)
      continue
    }
    const { moed, date: to } = midterm
    const from = known.date
    const id = `${base.id}:midterm-${known.id}:${to}`
    if (from !== to && from && !ask({ id, kind: 'moveMidterm', answer: true, moed, from, to })) {
      continue
    }
    const times = midterm.start || from !== to ? midterm : known
    midterms[at] = {
      ...known,
      date: to,
      start: times.start,
      end: times.end,
      note: known.note || midterm.note,
    }
  }

  const course = courseSchema.parse({
    ...base,
    midterms,
    number: base.number || number,
    points: base.points || entry?.points || '',
    lecturer: base.lecturer || entry?.lecturer || '',
    faculty: base.faculty || entry?.faculty || '',
    syllabus: base.syllabus || entry?.syllabus || '',
    exams,
    schedule: classes.schedule.filter((slot) => !dropped.includes(slot)),
  })
  report.name = course.name
  report.number = course.number
  report.addedClasses = classes.added
  report.changedClasses = classes.changed
  report.removedClasses = [...classes.removed, ...dropped]
  report.status = !saved ? 'new' : deepEqual(course, saved) ? 'unchanged' : 'updated'
  return { report, course: report.status === 'unchanged' ? null : course }
}

/** The saved semester an import belongs to: the same term, else the same name. */
export function findTargetSemester(
  data: AppData,
  imported: Pick<ImportedSemester, 'name' | 'term'>,
): Semester | undefined {
  const name = imported.name.toLowerCase()
  return (
    data.semesters.find((s) => s.name.toLowerCase() === name) ??
    data.semesters.find((s) => imported.term !== '' && semesterTerm(s) === imported.term)
  )
}

/**
 * Takes over the published dates. Sometimes only one end of a semester is
 * published, and the days off can include some that the user added.
 */
function withDates(
  semester: Semester,
  { dates, datesAreOfficial, fileDates, term }: ImportedSemester,
) {
  const known = semester.startDate !== '' || semester.endDate !== ''
  // The user can send a file to a semester it wasn't made for; its dates don't belong there.
  const own = semesterTerm(semester)
  if (own !== null && own !== term) return semester
  const next =
    dates && (datesAreOfficial || !known)
      ? {
          ...semester,
          startDate: dates.startDate || semester.startDate || fileDates?.startDate || '',
          endDate: dates.endDate || semester.endDate || fileDates?.endDate || '',
          daysOff: [...new Set([...semester.daysOff, ...dates.daysOff])].sort(),
        }
      : semester
  return semesterSchema.parse({ ...next, term: semester.term || term })
}

/**
 * Puts one imported semester into the data. Returns the same `data` object when
 * nothing changes. Details the user filled in are never overwritten; classes an
 * earlier import made follow the new schedule.
 */
export function applyImport(
  data: AppData,
  imported: ImportedSemester,
  choices: ImportChoices = {},
  targetId?: string,
): { data: AppData; report: SemesterReport } {
  const existing = targetId
    ? data.semesters.find((s) => s.id === targetId)
    : findTargetSemester(data, imported)
  const before = existing ?? createSemester(imported.name, newId())
  let semester = withDates(before, imported)
  const datesChanged = !deepEqual(
    [before.startDate, before.endDate, before.daysOff],
    [semester.startDate, semester.endDate, semester.daysOff],
  )

  const courses: CourseReport[] = []
  for (const importedCourse of imported.courses) {
    const { report, course } = applyCourse(
      importedCourse,
      semester,
      data.settings,
      choices,
      imported.courses.filter((other) => other !== importedCourse),
    )
    courses.push(report)
    if (!course) continue
    const isSaved = semester.courses.some((c) => c.id === course.id)
    semester = {
      ...semester,
      courses: isSaved
        ? semester.courses.map((c) => (c.id === course.id ? course : c))
        : [...semester.courses, course],
    }
  }

  const report = {
    semesterId: semester.id,
    name: semester.name,
    created: !existing,
    datesChanged,
    dates: {
      startDate: semester.startDate,
      endDate: semester.endDate,
      daysOff: semester.daysOff,
    },
    courses,
  }
  if (existing && deepEqual(semester, existing)) return { data, report }
  const semesters = existing
    ? data.semesters.map((s) => (s.id === existing.id ? semester : s))
    : [...data.semesters, semester]
  return { data: { ...data, semesters }, report }
}

/** Applies several semesters one after another, as {@link applyImport} does each. */
export function applyImports(
  data: AppData,
  semesters: readonly ImportedSemester[],
  choices?: ImportChoices,
  targetId?: string,
): { data: AppData; reports: SemesterReport[] } {
  const reports: SemesterReport[] = []
  let next = data
  for (const imported of semesters) {
    const result = applyImport(next, imported, choices, targetId)
    next = result.data
    reports.push(result.report)
  }
  return { data: next, reports }
}
