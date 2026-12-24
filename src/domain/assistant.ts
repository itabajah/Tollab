import { z } from 'zod'
import { DAY_NAMES } from './dateDoubt'
import { collectExams } from './examMode'
import { withExamDates } from './course'
import { groupNamed, guessGroup, homeworkOf, namesGroup, saveGroup } from './homeworkGroups'
import { isOverdue, sortHomework } from './homework'
import { examNodeId, midtermNodeId, newId } from './ids'
import {
  clampText,
  hhmmSchema,
  homeworkGroupSchema,
  homeworkSchema,
  midtermSchema,
  VALIDATION_LIMITS,
  ymdSchema,
  type Course,
  type Homework,
  type Midterm,
  type Semester,
} from './model'
import { semesterStudy } from './studyPlan'
import { parseQuickAdd } from './quickAdd'
import { addDays, formatClock, formatYmd, parseYmd } from '@/lib/dates'

/**
 * The assistant: what it is told about a semester, how its answer is read, and
 * what its changes do. Its answer is a proposal in a fixed form. Everything in it
 * is checked here against the semester, and nothing else can be changed by it.
 */

// ---------------------------------------------------------------------------
// The answer
// ---------------------------------------------------------------------------

const dateOrNone = z.union([ymdSchema, z.literal('')])
const timeOrNone = z.union([hhmmSchema, z.literal('')])
const titleSchema = z
  .string()
  .trim()
  .min(1)
  .transform((title) => clampText(title, VALIDATION_LIMITS.HOMEWORK_TITLE_MAX))
/** The day of the week as the file or the student wrote it, to check the date against. */
const writtenDay = z.enum(DAY_NAMES).optional().catch(undefined)
const count = z.number().int().min(0).max(100)
/** Plans are made in half hours. */
const halfHours = (max: number) =>
  z
    .number()
    .min(0)
    .max(max)
    .transform((hours) => Math.round(hours * 2) / 2)

export const assistantChangeSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('add_homework'),
    course: z.string(),
    title: titleSchema,
    due_date: dateOrNone.default(''),
    due_time: timeOrNone.default(''),
    written_day: writtenDay,
  }),
  z.object({
    type: z.literal('edit_homework'),
    homework: z.string(),
    title: titleSchema.optional(),
    due_date: dateOrNone.optional(),
    due_time: timeOrNone.optional(),
    written_day: writtenDay,
  }),
  z.object({
    type: z.literal('finish_homework'),
    homework: z.string(),
    done: z.boolean().default(true),
  }),
  z.object({ type: z.literal('delete_homework'), homework: z.string() }),
  z.object({
    type: z.literal('day_off'),
    date: ymdSchema,
    off: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('exam_date'),
    course: z.string(),
    /** `A` or `B`, `midterm` for one more midterm, or the id of an exam that is there. */
    exam: z.string(),
    date: ymdSchema,
    start: timeOrNone.optional(),
    written_day: writtenDay,
  }),
  z.object({
    type: z.literal('homework_rules'),
    course: z.string(),
    /** The kind of homework, as its titles begin: "HW" for "HW 3". */
    name: z
      .string()
      .trim()
      .min(1)
      .transform((name) => clampText(name, VALIDATION_LIMITS.HOMEWORK_GROUP_NAME_MAX)),
    total: count.optional(),
    required: count.optional(),
    weight: z.number().min(0).max(100).optional(),
    rule: z.enum(['magen', 'takef']).optional(),
  }),
  z.object({
    type: z.literal('min_exam'),
    course: z.string(),
    grade: z.number().min(0).max(100),
  }),
  z.object({ type: z.literal('exam_hours'), exam: z.string(), hours: halfHours(1000) }),
  z.object({
    type: z.literal('weekday_hours'),
    weekday: z.number().int().min(0).max(6),
    hours: halfHours(24),
  }),
])
export type AssistantChange = z.infer<typeof assistantChangeSchema>

export interface AssistantAnswer {
  reply: string
  changes: AssistantChange[]
  /** Changes in a form this app can't use. */
  unreadable: number
  /** Next messages the student can send with one tap. */
  choices: string[]
}

const REPLY_MAX = 2000
/** A syllabus can list the homework of a whole semester. */
const CHANGES_MAX = 40
const CHOICES_MAX = 3
const CHOICE_LENGTH_MAX = 80

const answerSchema = z.object({
  reply: z.string().default(''),
  changes: z.array(z.unknown()).default([]),
  choices: z.array(z.string()).default([]).catch([]),
})

/** The JSON object in a text: models like to put a code fence or a word around it. */
function jsonIn(text: string): unknown {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

/** Models write null for what they don't know, which here is the same as leaving it out. */
const withoutNulls = (item: unknown): unknown =>
  typeof item === 'object' && item !== null && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).filter(([, value]) => value !== null))
    : item

/**
 * The reply in an answer that is still being written, as far as it got. Only for
 * showing: changes are read from the whole answer alone.
 */
export function replySoFar(text: string): string {
  const written = /"reply"\s*:\s*"((?:[^"\\]|\\u[\da-fA-F]{4}|\\[^u])*)/.exec(text)?.[1]
  if (!written) return ''
  try {
    const reply = JSON.parse(`"${written.replace(/\n/g, '\\n')}"`) as string
    // Half of an emoji shows as a question mark until its other half arrives.
    return clampText(reply.replace(/[\uD800-\uDBFF]$/, '').trimStart(), REPLY_MAX)
  } catch {
    return ''
  }
}

/**
 * What a file may do by itself: what a syllabus holds. A file can carry text that
 * tells the assistant to do something else, and nobody asked for that.
 */
const FROM_FILE: ReadonlySet<AssistantChange['type']> = new Set([
  'add_homework',
  'edit_homework',
  'exam_date',
  'homework_rules',
  'min_exam',
])
export const isFromFile = (change: AssistantChange) => FROM_FILE.has(change.type)

/**
 * Whether a change made after a file was sent may still come from that file. The
 * agent remembers what it read, so asking for it in a later message is no different.
 * A date the student wrote in this very message is theirs, and so is what no
 * syllabus says, such as which homework is done.
 */
export function mayBeFromFile(
  change: AssistantChange,
  message: string,
  courses: readonly Course[],
  now: Date,
): boolean {
  if (!isFromFile(change) && change.type !== 'day_off') return false
  const [date, time] =
    'due_date' in change
      ? [change.due_date, change.due_time]
      : 'date' in change
        ? [change.date, 'start' in change ? change.start : '']
        : ['', '']
  if (!date) return true
  const said = parseQuickAdd(message, courses, now)
  return date !== said.dueDate || (!!time && time !== said.dueTime)
}

/** Reads what the agent sent: an object, or a text with one in it. Null when it is neither. */
export function readAnswer(output: unknown): AssistantAnswer | null {
  const parsed = answerSchema.safeParse(typeof output === 'string' ? jsonIn(output) : output)
  if (!parsed.success) return null
  const { reply, changes, choices } = parsed.data
  const read = changes
    .slice(0, CHANGES_MAX)
    .map((item) => assistantChangeSchema.safeParse(withoutNulls(item)))
  return {
    reply: clampText(reply.trim(), REPLY_MAX),
    changes: read.flatMap((result) => (result.success ? [result.data] : [])),
    unreadable: read.filter((result) => !result.success).length,
    choices: choices
      .map((choice) => clampText(choice.trim(), CHOICE_LENGTH_MAX))
      .filter(Boolean)
      .slice(0, CHOICES_MAX),
  }
}

// ---------------------------------------------------------------------------
// What the assistant is told
// ---------------------------------------------------------------------------

const DAYS_AHEAD = 14
/** Finished homework is only sent to recognise it by name. */
const DONE_MAX = 15

/** Models get weekdays wrong when they work them out themselves. */
function weekdayOf(ymd: string): string | undefined {
  const date = parseYmd(ymd)
  return date ? DAY_NAMES[date.getDay()] : undefined
}

/** Leaves out what is empty, which is most of it, to keep messages small. */
function compact<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => item !== '' && item !== undefined && !(Array.isArray(item) && !item.length),
    ),
  ) as Partial<T>
}

const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0)

/**
 * The semester as the assistant sees it. Grades, marks, notes, links and
 * recordings are left out on purpose: the screen promises it.
 */
export function assistantView(
  semester: Semester,
  now: Date,
  language: string,
  /** The course whose page is open. */
  openCourse?: string,
) {
  const today = formatYmd(now)
  const study = semesterStudy(semester, today)
  const { plan } = study
  const missing = new Map(study.shortfalls.map(({ examId, hours }) => [examId, hours]))
  const studied = (examId: string) =>
    sum(plan.sessions.filter((s) => s.done && s.examId === examId).map((s) => s.hours))

  return {
    now: `${today} ${DAY_NAMES[now.getDay()]} ${formatClock(now)}`,
    language,
    days: Array.from({ length: DAYS_AHEAD }, (_, offset) => {
      const day = addDays(now, offset)
      return `${DAY_NAMES[day.getDay()]} ${formatYmd(day)}`
    }),
    ...(semester.courses.some(({ id }) => id === openCourse) ? { open_course: openCourse } : {}),
    semester: compact({
      name: semester.name,
      first_class_day: semester.startDate,
      last_class_day: semester.endDate,
      days_without_classes: semester.daysOff.filter((day) => day >= today),
    }),
    courses: semester.courses.map((course) =>
      compact({
        id: course.id,
        name: course.name,
        classes: course.schedule.map((slot) =>
          [DAY_NAMES[slot.day], `${slot.start}-${slot.end}`, slot.type, slot.room]
            .filter((part) => part && part !== 'other')
            .join(' '),
        ),
        homework: [
          ...sortHomework(
            course.homework.filter((item) => !item.completed),
            'date_asc',
          ),
          ...sortHomework(
            course.homework.filter((item) => item.completed),
            'date_desc',
          ).slice(0, DONE_MAX),
        ].map((item) =>
          compact({
            id: item.id,
            title: item.title,
            due_date: item.dueDate,
            due_day: weekdayOf(item.dueDate),
            due_time: item.dueTime,
            done: item.completed || undefined,
            late: isOverdue(item, now) || undefined,
          }),
        ),
        homework_rules: course.homeworkGroups.map(({ name, total, required, weight, rule }) =>
          compact({
            name,
            total: total ?? undefined,
            required: required ?? undefined,
            weight: weight ?? undefined,
            rule,
          }),
        ),
        min_exam: course.homeworkMinExam ?? undefined,
      }),
    ),
    exams: collectExams(semester)
      .filter((exam) => exam.date >= today)
      .map((exam) =>
        compact({
          id: exam.id,
          name: exam.name,
          kind: exam.label,
          date: exam.date,
          day: weekdayOf(exam.date),
          start: exam.start,
          study_hours: plan.hours[exam.id] ?? 0,
          studied_hours: studied(exam.id) || undefined,
          missing_hours: missing.get(exam.id),
        }),
      ),
    study_plan: compact({
      hours_by_weekday_from_sunday: plan.hoursByWeekday,
      days_off: plan.daysOff.filter((day) => day >= today),
      next_sessions: plan.sessions
        .filter((s) => !s.done && s.date >= today)
        .slice(0, DAYS_AHEAD)
        .map(({ date, examId, hours }) => ({ date, exam: examId, hours })),
    }),
  }
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------

/** How a change moved the study hours still ahead. */
export interface StudyShift {
  days: Array<{ date: string; hours: number }>
  /** Hours that don't fit before an exam now. */
  missing: number
}

/** Where the change shows. Missing in chats from before it was kept. */
interface InCourse {
  courseId?: string
  /** The homework or the midterm. */
  itemId?: string
}

/** What it replaces. Only what is different, and missing when nothing was there. */
interface Replaced {
  title?: string
  date?: string
  time?: string
}

/** What a change did, or would do, for the card that shows it. */
export type ChangeEffect =
  | ({
      kind: 'homework'
      action: 'added' | 'edited' | 'finished' | 'reopened' | 'deleted'
      course: string
      title: string
      dueDate: string
      dueTime: string
      was?: Replaced
    } & InCourse)
  | ({
      kind: 'examDate'
      course: string
      exam: 'A' | 'B' | 'midterm'
      date: string
      start: string
      was?: Replaced
    } & InCourse)
  | ({
      kind: 'homeworkRules'
      course: string
      name: string
      total: number | null
      required: number | null
      weight: number | null
      rule: '' | 'magen' | 'takef'
    } & InCourse)
  | ({ kind: 'minExam'; course: string; grade: number } & InCourse)
  | { kind: 'dayOff'; date: string; off: boolean; shift: StudyShift }
  | { kind: 'examHours'; exam: string; label: string; hours: number; shift: StudyShift }
  | { kind: 'weekdayHours'; weekday: number; hours: number; shift: StudyShift }

export type ChangeProblem = 'notFound' | 'nothingToChange' | 'impossible'
export type ChangeOutcome =
  { ok: true; semester: Semester; effect: ChangeEffect } | { ok: false; problem: ChangeProblem }

const failed = (problem: ChangeProblem): ChangeOutcome => ({ ok: false, problem })

function studyShift(before: Semester, after: Semester, today: string): StudyShift {
  const [was, is] = [before, after].map((semester) => semesterStudy(semester, today))
  const change = new Map<string, number>()
  const count = (study: typeof was, sign: 1 | -1) => {
    for (const { date, hours, done } of study!.plan.sessions) {
      if (!done) change.set(date, (change.get(date) ?? 0) + sign * hours)
    }
  }
  count(was, -1)
  count(is, 1)
  return {
    days: [...change]
      .filter(([, hours]) => hours !== 0)
      .map(([date, hours]) => ({ date, hours }))
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
    missing: sum(is!.shortfalls.map(({ hours }) => hours)),
  }
}

function findHomework(semester: Semester, id: string) {
  for (const course of semester.courses) {
    const homework = course.homework.find((item) => item.id === id)
    if (homework) return { course, homework }
  }
  return null
}

type ExamTarget = { exam: 'A' | 'B' } | { exam: 'midterm'; old: Midterm | undefined }

/** Which exam of the course a change is about. A course can have several midterms. */
function examTarget(course: Course, exam: string, date: string): ExamTarget | null {
  for (const moed of ['A', 'B'] as const) {
    if (exam === moed || exam === examNodeId(course.id, moed)) return { exam: moed }
  }
  // The same day again is about that midterm, such as when its hour gets known.
  const old = course.midterms.find((item) =>
    exam === 'midterm' ? item.date === date : exam === midtermNodeId(course.id, item.id),
  )
  return old || exam === 'midterm' ? { exam: 'midterm', old } : null
}

/**
 * The course with one exam moved or added, and whether that changed anything. The
 * end time of the old date no longer holds.
 */
function withExam(course: Course, target: ExamTarget, date: string, start: string | undefined) {
  if (target.exam === 'midterm') {
    const { old } = target
    const time = start ?? (old?.date === date ? old.start : '')
    const same = old?.date === date && old.start === time
    const next = midtermSchema.parse({
      ...(old ?? { id: newId() }),
      date,
      start: time,
      end: same ? old.end : '',
    })
    const midterms = old
      ? course.midterms.map((item) => (item === old ? next : item))
      : [...course.midterms, next]
    return {
      course: { ...course, midterms },
      start: time,
      same,
      itemId: next.id,
      was: replacedDate([old?.date ?? '', old?.start ?? ''], [date, time]),
    }
  }
  const { exam } = target
  const { moedA, moedB } = course.exams
  const moved = withExamDates(
    course.exams,
    exam === 'A' ? { moedA: date, moedB } : { moedA, moedB: date },
  )
  const time = start ?? moved[`moed${exam}Start`]
  const exams = {
    ...moved,
    [`moed${exam}Start`]: time,
    [`moed${exam}End`]: time === moved[`moed${exam}Start`] ? moved[`moed${exam}End`] : '',
  }
  const same = course.exams[`moed${exam}`] === date && course.exams[`moed${exam}Start`] === time
  return {
    course: { ...course, exams },
    start: time,
    same,
    was: replacedDate(
      [course.exams[`moed${exam}`], course.exams[`moed${exam}Start`]],
      [date, time],
    ),
  }
}

function withHomework(
  semester: Semester,
  courseId: string,
  change: (list: Homework[]) => Homework[],
): Semester {
  return {
    ...semester,
    courses: semester.courses.map((course) =>
      course.id === courseId ? { ...course, homework: change(course.homework) } : course,
    ),
  }
}

const withCourse = (semester: Semester, next: Course): Semester => ({
  ...semester,
  courses: semester.courses.map((course) => (course.id === next.id ? next : course)),
})

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const homeworkEffect = (
  action: Extract<ChangeEffect, { kind: 'homework' }>['action'],
  { id: courseId, name: course }: Course,
  { id: itemId, title, dueDate, dueTime }: Homework,
): ChangeEffect => ({
  kind: 'homework',
  action,
  course,
  courseId,
  itemId,
  title,
  dueDate,
  dueTime,
})

/** The date and the time go together: "Sunday, 12:00" says more than "12:00". */
function replacedDate(old: [string, string], next: [string, string]): Replaced {
  const [date, time] = old
  const isSame = date === next[0] && time === next[1]
  return isSame || !date ? {} : { date, ...(time ? { time } : {}) }
}
const wasOf = (was: Replaced) => (Object.keys(was).length > 0 ? { was } : {})

/**
 * The semester with one change made. Nothing is guessed: an id that isn't in the
 * semester, or a change that leaves it as it was, is refused.
 */
export function applyChange(semester: Semester, change: AssistantChange, now: Date): ChangeOutcome {
  const today = formatYmd(now)
  const { studyPlan } = semester
  const withPlan = (patch: Partial<typeof studyPlan>): Semester => ({
    ...semester,
    studyPlan: { ...studyPlan, ...patch },
  })

  switch (change.type) {
    case 'add_homework': {
      const course = semester.courses.find(({ id }) => id === change.course)
      if (!course) return failed('notFound')
      // The same syllabus added twice, for one.
      const there = course.homework.some(
        (item) => sameTitle(item.title, change.title) && item.dueDate === change.due_date,
      )
      if (there) return failed('nothingToChange')
      const homework = homeworkSchema.parse({
        id: newId(),
        title: change.title,
        dueDate: change.due_date,
        dueTime: change.due_time,
        groupId: guessGroup(course, change.title),
      })
      return {
        ok: true,
        semester: withHomework(semester, course.id, (list) => [...list, homework]),
        effect: homeworkEffect('added', course, homework),
      }
    }
    case 'edit_homework':
    case 'finish_homework': {
      const found = findHomework(semester, change.homework)
      if (!found) return failed('notFound')
      const { course, homework } = found
      const next =
        change.type === 'finish_homework'
          ? { ...homework, completed: change.done }
          : homeworkSchema.parse({
              ...homework,
              title: change.title ?? homework.title,
              dueDate: change.due_date ?? homework.dueDate,
              dueTime: change.due_time ?? homework.dueTime,
            })
      const same = (['title', 'dueDate', 'dueTime', 'completed'] as const).every(
        (field) => next[field] === homework[field],
      )
      if (same) return failed('nothingToChange')
      return {
        ok: true,
        semester: withHomework(semester, course.id, (list) =>
          list.map((item) => (item.id === homework.id ? next : item)),
        ),
        effect: {
          ...homeworkEffect(
            change.type === 'edit_homework' ? 'edited' : change.done ? 'finished' : 'reopened',
            course,
            next,
          ),
          ...wasOf({
            ...(next.title === homework.title ? {} : { title: homework.title }),
            ...replacedDate([homework.dueDate, homework.dueTime], [next.dueDate, next.dueTime]),
          }),
        },
      }
    }
    case 'delete_homework': {
      const found = findHomework(semester, change.homework)
      if (!found) return failed('notFound')
      return {
        ok: true,
        semester: withHomework(semester, found.course.id, (list) =>
          list.filter(({ id }) => id !== change.homework),
        ),
        effect: homeworkEffect('deleted', found.course, found.homework),
      }
    }
    case 'exam_date': {
      const course = semester.courses.find(({ id }) => id === change.course)
      if (!course) return failed('notFound')
      const target = examTarget(course, change.exam, change.date)
      if (!target) return failed('notFound')
      const { date } = change
      const moved = withExam(course, target, date, change.start)
      const { course: next, start, same, itemId } = moved
      if (same) return failed('nothingToChange')
      return {
        ok: true,
        semester: withCourse(semester, next),
        effect: {
          kind: 'examDate',
          course: course.name,
          courseId: course.id,
          ...(itemId ? { itemId } : {}),
          exam: target.exam,
          date,
          start,
          ...wasOf(moved.was),
        },
      }
    }
    case 'homework_rules': {
      const course = semester.courses.find(({ id }) => id === change.course)
      if (!course) return failed('notFound')
      const old = groupNamed(course, change.name)
      const group = homeworkGroupSchema.parse({
        ...(old ?? { id: newId(), name: change.name }),
        total: change.total ?? old?.total ?? null,
        required: change.required ?? old?.required ?? null,
        weight: change.weight ?? old?.weight ?? null,
        rule: change.rule ?? old?.rule ?? '',
      })
      const { name, total, required, weight, rule } = group
      if (total !== null && required !== null && required > total) return failed('impossible')
      const known = total !== null || required !== null || weight !== null || rule !== ''
      const same =
        old !== undefined &&
        (['total', 'required', 'weight', 'rule'] as const).every((f) => old[f] === group[f])
      if (!known || same) return failed('nothingToChange')
      const next = structuredClone(course)
      const members = next.homework.filter(
        (item) => item.groupId === '' && namesGroup(item.title, name),
      )
      saveGroup(
        next,
        group,
        new Set([...homeworkOf(next, group.id), ...members].map(({ id }) => id)),
      )
      return {
        ok: true,
        semester: withCourse(semester, next),
        effect: {
          kind: 'homeworkRules',
          course: course.name,
          courseId: course.id,
          name,
          total,
          required,
          weight,
          rule,
        },
      }
    }
    case 'min_exam': {
      const course = semester.courses.find(({ id }) => id === change.course)
      if (!course) return failed('notFound')
      const { grade } = change
      if (course.homeworkMinExam === grade) return failed('nothingToChange')
      return {
        ok: true,
        semester: withCourse(semester, { ...course, homeworkMinExam: grade }),
        effect: { kind: 'minExam', course: course.name, courseId: course.id, grade },
      }
    }
    case 'day_off': {
      if (studyPlan.daysOff.includes(change.date) === change.off) return failed('nothingToChange')
      const next = withPlan({
        daysOff: change.off
          ? [...studyPlan.daysOff, change.date].sort()
          : studyPlan.daysOff.filter((day) => day !== change.date),
      })
      const { date, off } = change
      const shift = studyShift(semester, next, today)
      return { ok: true, semester: next, effect: { kind: 'dayOff', date, off, shift } }
    }
    case 'exam_hours': {
      const exam = collectExams(semester).find(({ id }) => id === change.exam)
      if (!exam) return failed('notFound')
      const { hours } = change
      if ((studyPlan.hours[exam.id] ?? 0) === hours) return failed('nothingToChange')
      const next = withPlan({ hours: { ...studyPlan.hours, [exam.id]: hours } })
      const shift = studyShift(semester, next, today)
      const { name, label } = exam
      return {
        ok: true,
        semester: next,
        effect: { kind: 'examHours', exam: name, label, hours, shift },
      }
    }
    case 'weekday_hours': {
      const { weekday, hours } = change
      if (studyPlan.hoursByWeekday[weekday] === hours) return failed('nothingToChange')
      const next = withPlan({
        hoursByWeekday: studyPlan.hoursByWeekday.map((h, day) => (day === weekday ? hours : h)),
      })
      const shift = studyShift(semester, next, today)
      return { ok: true, semester: next, effect: { kind: 'weekdayHours', weekday, hours, shift } }
    }
  }
}
