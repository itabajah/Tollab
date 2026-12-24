import { z } from 'zod'
import { parseYmd } from '@/lib/dates'

/**
 * Single source of truth for the Tollab domain model.
 * All persistence (localStorage v3, cloud payloads, export files) and all UI
 * state flow through these schemas; parsing fills defaults and validates.
 */

/**
 * Newest saved-data revision this build understands. Raise it whenever a saved
 * field is added or changed, and write it as `dataVersion` next to `v`. A build
 * that meets a higher number must not write, because it would strip the fields
 * it doesn't know. A missing `dataVersion` means 3.
 */
export const SUPPORTED_DATA_VERSION = 7

/** True when a stored, cloud or exported record was written by a newer build. */
export function isFromNewerVersion(record: unknown): boolean {
  if (typeof record !== 'object' || record === null) return false
  const { v, version, dataVersion } = record as Record<string, unknown>
  return (
    [v, version].some((n) => typeof n === 'number' && n > 3) ||
    (typeof dataVersion === 'number' && dataVersion > SUPPORTED_DATA_VERSION)
  )
}

export const VALIDATION_LIMITS = {
  COURSE_NAME_MAX: 100,
  COURSE_NUMBER_MAX: 20,
  COURSE_POINTS_MAX: 10,
  COURSE_GRADE_MAX: 10,
  /** Lecturer, faculty and location. */
  COURSE_DETAIL_MAX: 200,
  HOMEWORK_TITLE_MAX: 200,
  HOMEWORK_GROUP_NAME_MAX: 50,
  RECORDING_TAB_NAME_MAX: 50,
  NOTES_MAX: 5000,
  URL_MAX: 2048,
  PROFILE_NAME_MAX: 50,
  SEMESTER_NAME_MAX: 50,
  CUSTOM_EXAM_LABEL_MAX: 30,
  /** Lesson number, registration group. */
  CLASS_CODE_MAX: 20,
} as const

/** Cuts text to `max` UTF-16 units without splitting an emoji in half. */
export function clampText(text: string, max: number): string {
  if (text.length <= max) return text
  const last = text.charCodeAt(max - 1)
  const splitsPair = last >= 0xd800 && last <= 0xdbff
  return text.slice(0, splitsPair ? max - 1 : max)
}

/**
 * Free text with a length limit. Over-long text is shortened, never rejected:
 * one rejected field would make the whole profile unreadable.
 */
const limitedText = (max: number) => z.string().transform((text) => clampText(text, max))

export const hhmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM (00:00-23:59)')

export const ymdSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')
  .refine((s) => parseYmd(s) !== null, 'expected a real calendar date')

/**
 * A date field that may be unset ('') or a valid YYYY-MM-DD calendar date. Any
 * invalid value — malformed OR shape-valid-but-impossible like 2026-02-31 (which
 * a bad importer can produce) — coerces to '' rather than failing, so sort and
 * urgency agree on it and one bad date can't sink the whole profile on read.
 */
export const optionalYmdSchema = z
  .string()
  .transform((s) => (parseYmd(s) !== null ? s : ''))
  .default('')

/** A time field that may be unset (''). Like dates, an invalid value reads as unset. */
export const optionalHhmmSchema = z
  .string()
  .transform((s) => (hhmmSchema.safeParse(s).success ? s : ''))
  .default('')

export const CLASS_TYPES = ['lecture', 'tutorial', 'lab', 'seminar', 'project', 'other'] as const
export const classTypeSchema = z.enum(CLASS_TYPES).default('other').catch('other')
export type ClassType = z.infer<typeof classTypeSchema>

/** One weekly class. */
export const scheduleSlotSchema = z.object({
  /** Unique within the course. Filled in by the course schema when missing. */
  id: z.string().default(''),
  day: z.number().int().min(0).max(6),
  start: hhmmSchema,
  end: hhmmSchema,
  type: classTypeSchema,
  /** The Technion lesson number, such as "10". */
  number: limitedText(VALIDATION_LIMITS.CLASS_CODE_MAX).default(''),
  /** What the class is called when its type is 'other', such as "יוגה". */
  title: limitedText(VALIDATION_LIMITS.COURSE_DETAIL_MAX).default(''),
  /** '' means the course's own location. */
  room: limitedText(VALIDATION_LIMITS.COURSE_DETAIL_MAX).default(''),
  /** '' means the course's own lecturer. */
  lecturer: limitedText(VALIDATION_LIMITS.COURSE_DETAIL_MAX).default(''),
  /** Registration group from the course catalog. */
  group: limitedText(VALIDATION_LIMITS.CLASS_CODE_MAX).default(''),
  /** A repeated import replaces only the classes an import made. */
  source: z.enum(['manual', 'import']).default('manual').catch('manual'),
})
export type ScheduleSlot = z.infer<typeof scheduleSlotSchema>

/**
 * Gives every class an id. Classes saved before ids existed get one made from
 * their day and time, so each synced device arrives at the same id.
 */
function withClassIds(slots: ScheduleSlot[]): ScheduleSlot[] {
  const taken = new Set<string>()
  const own = new Set(slots.map((slot) => slot.id))
  return slots.map((slot) => {
    const base = slot.id || `${slot.day}-${slot.start}-${slot.end}`
    let id = base
    for (let n = 2; taken.has(id) || (id !== slot.id && own.has(id)); n++) id = `${base}#${n}`
    taken.add(id)
    return id === slot.id ? slot : { ...slot, id }
  })
}

export const homeworkLinkSchema = z.object({
  label: z.string().default(''),
  url: limitedText(VALIDATION_LIMITS.URL_MAX),
})
export type HomeworkLink = z.infer<typeof homeworkLinkSchema>

/** The number a teacher gave, with room for bonus points; null when there is none. */
const markSchema = z.number().min(0).max(200).nullable().default(null).catch(null)

export const homeworkSchema = z
  .object({
    id: z.string(),
    // Older builds could save a cleared title, so a blank one has to stay readable.
    title: limitedText(VALIDATION_LIMITS.HOMEWORK_TITLE_MAX).transform((t) => t || 'Untitled'),
    dueDate: optionalYmdSchema,
    /** Optional 'HH:MM'. Without it the homework is due by the end of the day. */
    dueTime: optionalHhmmSchema,
    completed: z.boolean().default(false),
    notes: limitedText(VALIDATION_LIMITS.NOTES_MAX).default(''),
    links: z.array(homeworkLinkSchema).default([]),
    /** The group whose rules it counts under; '' = none. One that is gone counts as none. */
    groupId: z.string().default(''),
    mark: markSchema,
  })
  // A time means nothing without its date.
  .transform((hw) => (hw.dueTime && !hw.dueDate ? { ...hw, dueTime: '' } : hw))
export type Homework = z.infer<typeof homeworkSchema>

const countSchema = z.number().int().min(0).max(100)

/**
 * Homework of one kind and how it counts, as the course's syllabus states it:
 * "Webwork, 10 of 12, 5% magen". What the user hasn't filled in is null or ''.
 */
export const homeworkGroupSchema = z.object({
  id: z.string(),
  name: limitedText(VALIDATION_LIMITS.HOMEWORK_GROUP_NAME_MAX).default(''),
  /** How many are given in the semester. */
  total: countSchema.nullable().default(null).catch(null),
  /** How many of them have to be handed in, and so count. */
  required: countSchema.nullable().default(null).catch(null),
  /** Percent of the final grade. */
  weight: z.number().min(0).max(100).nullable().default(null).catch(null),
  /** Magen counts only when it raises the final grade, takef always. */
  rule: z.enum(['', 'magen', 'takef']).default('').catch(''),
  /** Finished ones that aren't in the homework list. */
  doneElsewhere: countSchema.default(0).catch(0),
})
export type HomeworkGroup = z.infer<typeof homeworkGroupSchema>

export const recordingItemSchema = z.object({
  id: z.string(),
  name: z.string().default(''),
  videoLink: limitedText(VALIDATION_LIMITS.URL_MAX).default(''),
  slideLink: limitedText(VALIDATION_LIMITS.URL_MAX).default(''),
  watched: z.boolean().default(false),
})
export type RecordingItem = z.infer<typeof recordingItemSchema>

export const recordingTabSchema = z.object({
  id: z.string(),
  name: limitedText(VALIDATION_LIMITS.RECORDING_TAB_NAME_MAX).transform((n) => n || 'Tab'),
  items: z.array(recordingItemSchema).default([]),
})
export type RecordingTab = z.infer<typeof recordingTabSchema>

/** The two built-in recording tabs that cannot be renamed or deleted. */
export const PROTECTED_TAB_IDS = ['lectures', 'tutorials'] as const

export function createDefaultRecordingTabs(): RecordingTab[] {
  return [
    { id: 'lectures', name: 'Lectures', items: [] },
    { id: 'tutorials', name: 'Tutorials', items: [] },
  ]
}

// Enum view-preferences use `.catch` so a value written by a newer build (or a
// corrupted one) degrades to the default on read instead of failing the whole
// profile parse — offline-first data must survive schema drift, never vanish.
export const homeworkSortSchema = z
  .enum(['manual', 'date_asc', 'date_desc', 'completed_first', 'incomplete_first', 'name_asc'])
  .default('date_asc')
  .catch('date_asc')
export type HomeworkSort = z.infer<typeof homeworkSortSchema>

export const recordingSortSchema = z
  .enum(['default', 'manual', 'name_asc', 'name_desc', 'watched_first', 'unwatched_first'])
  .default('default')
  .catch('default')
export type RecordingSort = z.infer<typeof recordingSortSchema>

export const examDatesSchema = z
  .object({
    moedA: optionalYmdSchema,
    moedB: optionalYmdSchema,
    moedAStart: optionalHhmmSchema,
    moedAEnd: optionalHhmmSchema,
    moedBStart: optionalHhmmSchema,
    moedBEnd: optionalHhmmSchema,
  })
  .transform((exams) => ({
    ...exams,
    ...(exams.moedA ? {} : { moedAStart: '', moedAEnd: '' }),
    ...(exams.moedB ? {} : { moedBStart: '', moedBEnd: '' }),
  }))
export type ExamDates = z.infer<typeof examDatesSchema>

/** How a course's grade enters the average. */
export const gradeTypeSchema = z
  .enum(['numeric', 'passFail', 'excluded'])
  .default('numeric')
  .catch('numeric')
export type GradeType = z.infer<typeof gradeTypeSchema>

export const midtermSchema = z.object({
  id: z.string(),
  moed: z.enum(['A', 'B', 'C']).default('A').catch('A'),
  date: optionalYmdSchema,
  start: optionalHhmmSchema,
  end: optionalHhmmSchema,
  /** Such as which students it is for. */
  note: limitedText(VALIDATION_LIMITS.COURSE_DETAIL_MAX).default(''),
})
export type Midterm = z.infer<typeof midtermSchema>

export const courseSchema = z.object({
  id: z.string(),
  name: z.string().min(1).pipe(limitedText(VALIDATION_LIMITS.COURSE_NAME_MAX)),
  color: z.string(),
  number: limitedText(VALIDATION_LIMITS.COURSE_NUMBER_MAX).default(''),
  points: limitedText(VALIDATION_LIMITS.COURSE_POINTS_MAX).default(''),
  lecturer: limitedText(VALIDATION_LIMITS.COURSE_DETAIL_MAX).default(''),
  faculty: limitedText(VALIDATION_LIMITS.COURSE_DETAIL_MAX).default(''),
  location: limitedText(VALIDATION_LIMITS.COURSE_DETAIL_MAX).default(''),
  grade: limitedText(VALIDATION_LIMITS.COURSE_GRADE_MAX).default(''),
  // Free text (a description that may embed links), not a bare URL — the Technion
  // catalog fills this with the course's prose syllabus. Sized like `notes`.
  syllabus: limitedText(VALIDATION_LIMITS.NOTES_MAX).default(''),
  notes: limitedText(VALIDATION_LIMITS.NOTES_MAX).default(''),
  gradeType: gradeTypeSchema,
  exams: examDatesSchema.prefault({}),
  midterms: z.array(midtermSchema).default([]),
  schedule: z.array(scheduleSlotSchema).default([]).transform(withClassIds),
  homework: z.array(homeworkSchema).default([]),
  homeworkGroups: z.array(homeworkGroupSchema).default([]),
  /** The exam grade below which homework doesn't count; null = none known. */
  homeworkMinExam: z.number().min(0).max(100).nullable().default(null).catch(null),
  recordings: z
    .object({ tabs: z.array(recordingTabSchema) })
    .default(() => ({ tabs: createDefaultRecordingTabs() })),
  // Persisted view preferences (the legacy app lost these on reload).
  homeworkSort: homeworkSortSchema,
  recordingsSort: z.record(z.string(), recordingSortSchema).default({}),
  showCompletedHomework: z.boolean().default(true),
})
export type Course = z.infer<typeof courseSchema>

export const customExamSchema = z.object({
  id: z.string(),
  name: z.string().min(1).pipe(limitedText(VALIDATION_LIMITS.COURSE_NAME_MAX)),
  label: limitedText(VALIDATION_LIMITS.CUSTOM_EXAM_LABEL_MAX).default(''),
  date: ymdSchema,
  color: z.string().default(''),
})
export type CustomExam = z.infer<typeof customExamSchema>

export const calendarSettingsSchema = z.object({
  startHour: z.number().int().min(0).max(23).default(8),
  endHour: z.number().int().min(1).max(24).default(20),
  visibleDays: z.array(z.number().int().min(0).max(6)).default([0, 1, 2, 3, 4, 5]),
})
export type CalendarSettings = z.infer<typeof calendarSettingsSchema>

export const examViewModeSchema = z.enum(['auto', 'semester', 'exam']).default('auto').catch('auto')
export type ExamViewMode = z.infer<typeof examViewModeSchema>

/** A list of real dates, each once, in order; anything else is dropped. */
const ymdListSchema = z
  .array(z.string())
  .default([])
  .transform((days) => [...new Set(days)].filter((day) => parseYmd(day) !== null).sort())

const studyHoursSchema = z.number().min(0).max(24)

export const studySessionSchema = z.object({
  id: z.string(),
  /** The exam's node id, as `examNodeId` makes it. */
  examId: z.string(),
  date: optionalYmdSchema,
  hours: studyHoursSchema.catch(0),
  done: z.boolean().default(false),
})
export type StudySession = z.infer<typeof studySessionSchema>

/** What the user has time for, what each exam needs, and the sessions planned from it. */
export const studyPlanSchema = z.object({
  /** Sunday first. */
  hoursByWeekday: z
    .array(studyHoursSchema)
    .length(7)
    .default(() => Array<number>(7).fill(4))
    .catch(() => Array<number>(7).fill(4)),
  daysOff: ymdListSchema,
  /** First day to study for the exams after classes; '' = the day after the last class. */
  finalsFrom: optionalYmdSchema,
  /** Total study hours per exam node id. */
  hours: z.record(z.string(), z.number().min(0).max(1000)).default({}).catch({}),
  sessions: z
    .array(studySessionSchema)
    .default([])
    .transform((sessions) => sessions.filter((s) => s.date !== '' && s.hours > 0)),
})
export type StudyPlanData = z.infer<typeof studyPlanSchema>

/**
 * What Moodle last said about one deadline, kept after its homework is deleted.
 * It tells a deadline Moodle moved from one the user changed, and keeps a second
 * import from bringing back what the user deleted or left out.
 */
export const moodleItemSchema = z.object({
  /** The id of the event in Moodle's calendar. */
  id: z.string(),
  /** 'YYYY-MM-DD HH:MM' */
  due: z.string().default(''),
  /** The homework it belongs to; '' when the user left it out. */
  homeworkId: z.string().default(''),
})
export type MoodleItem = z.infer<typeof moodleItemSchema>

export const semesterSchema = z.object({
  id: z.string(),
  name: z.string().min(1).pipe(limitedText(VALIDATION_LIMITS.SEMESTER_NAME_MAX)),
  /** First and last day of classes. Exams come after `endDate`. '' = unknown. */
  startDate: optionalYmdSchema,
  endDate: optionalYmdSchema,
  /** Dates between them without classes, in order. */
  daysOff: ymdListSchema,
  /** Technion catalog term such as '2026-201', '' = take it from the name. */
  term: z
    .string()
    .transform((term) => (/^\d{4}-20[0-2]$/.test(term) ? term : ''))
    .default(''),
  courses: z.array(courseSchema).default([]),
  calendarSettings: calendarSettingsSchema.prefault({}),
  examViewMode: examViewModeSchema,
  hiddenExamIds: z.array(z.string()).default([]),
  customExams: z.array(customExamSchema).default([]),
  studyPlan: studyPlanSchema.prefault({}),
  moodleItems: z.array(moodleItemSchema).default([]),
})
export type Semester = z.infer<typeof semesterSchema>

export const settingsSchema = z.object({
  theme: z.enum(['light', 'dark']).default('light').catch('light'),
  /**
   * Shows the device's light or dark mode instead of `theme`. A field of its own
   * and not a third `theme`, which older versions would read as light and save.
   * Off in data saved before it existed, so nobody's screen changes by itself.
   */
  themeFromDevice: z.boolean().default(false).catch(false),
  colorTheme: z.enum(['colorful', 'single', 'mono']).default('colorful').catch('colorful'),
  baseColorHue: z.number().min(0).max(360).default(200),
  // Global display filters (homework sidebar / recordings): both hide the
  // "done" items by default, matching a to-do list's natural resting state.
  showCompleted: z.boolean().default(false),
  showWatchedRecordings: z.boolean().default(false),
})
export type Settings = z.infer<typeof settingsSchema>

/** The average the user aims for, and what they earned before the saved semesters. */
export const gradeGoalSchema = z.object({
  target: z.number().min(0).max(100).nullable().default(null).catch(null),
  priorPoints: z.number().min(0).max(500).default(0).catch(0),
  priorAverage: z.number().min(0).max(100).default(0).catch(0),
})
export type GradeGoal = z.infer<typeof gradeGoalSchema>

export const appDataSchema = z.object({
  semesters: z.array(semesterSchema).default([]),
  settings: settingsSchema.prefault({}),
  gradeGoal: gradeGoalSchema.prefault({}),
  lastModified: z.string(),
})
export type AppData = z.infer<typeof appDataSchema>

export const profileMetaSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(VALIDATION_LIMITS.PROFILE_NAME_MAX),
})
export type ProfileMeta = z.infer<typeof profileMetaSchema>

/** A new profile. It follows the device's light or dark mode until one is picked. */
export function createEmptyAppData(lastModified: string): AppData {
  return appDataSchema.parse({ semesters: [], settings: { themeFromDevice: true }, lastModified })
}
