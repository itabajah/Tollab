import { guessGroup } from '@/domain/homeworkGroups'
import { homeworkSchema, type Course, type Homework, type Semester } from '@/domain/model'
import {
  canonicalCourseName,
  canonicalCourseNumber,
  splitCourseNumber,
} from '@/domain/courseIdentity'
import { semesterTerm } from '@/domain/semester'
import type { MoodleEvent } from './moodle'

/**
 * Puts Moodle's deadlines into a semester. Pure, so the preview and saving run
 * the same rules. An import never deletes homework, and of homework that is
 * already saved it changes only the due date, and only when Moodle moved it.
 */

export interface MoodleChoices {
  /** Course id by Moodle category; '' leaves the category out. */
  courses?: Readonly<Record<string, string>>
  /** Whether to add the homework or take over the new date, by event id. */
  include?: Readonly<Record<string, boolean>>
}

export type MoodleStatus =
  | 'new'
  /** Not in Tollab, because the user deleted it or left it out before. */
  | 'leftOut'
  /** The user seems to have typed it in already. */
  | 'typed'
  /** In Tollab, and Moodle has a new due date. */
  | 'moved'
  /** In Tollab, with nothing to change. */
  | 'same'

export interface MoodleReportItem {
  event: MoodleEvent
  status: MoodleStatus
  checked: boolean
  /** New, but its deadline has passed. */
  past: boolean
  /** The saved homework, for 'typed', 'moved' and 'same'. */
  homework: Homework | null
  /** 'moved', and the user had changed the date too. */
  edited: boolean
}

export interface MoodleGroup {
  category: string
  courseId: string
  items: MoodleReportItem[]
}

export interface MoodleResult {
  semester: Semester
  groups: MoodleGroup[]
  added: number
  moved: number
}

type Due = Pick<Homework, 'dueDate' | 'dueTime'>
const dueOf = ({ dueDate, dueTime }: Due) => `${dueDate} ${dueTime}`.trim()

/** The same on every device, so two devices importing one file make one homework. */
const homeworkIdOf = (event: MoodleEvent) => `moodle-${event.id}`

/**
 * The course a Moodle short name means. The Technion's are the course number and
 * the part of the year, "02340247.200": 200 is winter, 201 spring, 202 summer.
 */
function findCourse(category: string, semester: Semester): string {
  const { courses } = semester
  const part = /\.(20[0-2])$/.exec(category)?.[1]
  const term = semesterTerm(semester)
  // The same course in another semester has other homework.
  if (part && term && !term.endsWith(`-${part}`)) return ''
  const numbers = (category.match(/(?<!\d)\d{6,8}(?!\d)/g) ?? []).map(canonicalCourseNumber)
  const named = courses.map((course) => ({ id: course.id, ...splitCourseNumber(course) }))
  const byNumber = named.filter(
    (c) => c.number && numbers.includes(canonicalCourseNumber(c.number)),
  )
  if (byNumber.length === 1) return byNumber[0]!.id
  if (byNumber.length > 1) return ''
  const name = canonicalCourseName(splitCourseNumber({ number: '', name: category }).name)
  const byName = named.filter((c) => name !== '' && canonicalCourseName(c.name) === name)
  return byName.length === 1 ? byName[0]!.id : ''
}

export function applyMoodle(
  semester: Semester,
  events: readonly MoodleEvent[],
  choices: MoodleChoices,
  now: { date: string; time: string },
): MoodleResult {
  const known = new Map(semester.moodleItems.map((item) => [item.id, item]))
  const saved = new Map(
    semester.courses.flatMap((course) =>
      course.homework.map((homework) => [homework.id, { homework, courseId: course.id }] as const),
    ),
  )
  const linked = (event: MoodleEvent) =>
    saved.get(known.get(event.id)?.homeworkId ?? '') ?? saved.get(homeworkIdOf(event))
  const taken = new Set(events.flatMap((event) => linked(event)?.homework.id ?? []))
  for (const item of semester.moodleItems) taken.add(item.homeworkId)

  const reportItem = (event: MoodleEvent, group: readonly MoodleEvent[], course?: Course) => {
    const item = known.get(event.id)
    const make = (
      status: MoodleStatus,
      suggested: boolean,
      more: Partial<MoodleReportItem> = {},
    ): MoodleReportItem => ({
      event,
      status,
      checked: status !== 'same' && !!course && (choices.include?.[event.id] ?? suggested),
      past: false,
      homework: null,
      edited: false,
      ...more,
    })

    const homework = linked(event)?.homework
    if (homework) {
      const due = dueOf(event)
      if (dueOf(homework) === due || item?.due === due) return make('same', false, { homework })
      // Homework typed in by hand often has no time; that is not a changed date.
      const edited =
        !item ||
        (dueOf(homework) !== item.due &&
          !(homework.dueTime === '' && item.due.startsWith(`${homework.dueDate} `)))
      return make('moved', !edited, { homework, edited })
    }
    if (item) return make('leftOut', false)

    const free = (course?.homework ?? []).filter((hw) => !taken.has(hw.id))
    const title = canonicalCourseName(event.title)
    const sameDay = free.filter((hw) => hw.dueDate === event.dueDate)
    const alone =
      group.filter((e) => e.dueDate === event.dueDate && e.isDeadline && !linked(e)).length === 1
    const typed =
      free.find((hw) => canonicalCourseName(hw.title) === title) ??
      // On one day, homework under another name is only surely the same if there is just one.
      (event.isDeadline && alone && sameDay.length === 1 ? sameDay[0] : undefined)
    if (typed) {
      taken.add(typed.id)
      return make('typed', false, { homework: typed })
    }
    const past = dueOf(event) < `${now.date} ${now.time}`
    return make('new', event.isDeadline && !past, { past })
  }

  const byCategory = new Map<string, MoodleEvent[]>()
  for (const event of [...events].sort((a, b) => (dueOf(a) < dueOf(b) ? -1 : 1))) {
    byCategory.set(event.category, [...(byCategory.get(event.category) ?? []), event])
  }
  const groups = [...byCategory].map(([category, group]): MoodleGroup => {
    // A course the user chose for this category in an earlier import.
    const before = group.map((event) => linked(event)?.courseId).find(Boolean)
    const courseId = choices.courses?.[category] ?? before ?? findCourse(category, semester)
    const course = semester.courses.find((c) => c.id === courseId)
    return {
      category,
      courseId: course?.id ?? '',
      items: group.map((event) => reportItem(event, group, course)),
    }
  })

  let added = 0
  let moved = 0
  const additions = new Map<string, Homework[]>()
  const dates = new Map<string, Due>()
  for (const { courseId, items } of groups) {
    // Without a course nothing was decided, so the next import asks again.
    if (!courseId) continue
    for (const { event, status, checked, homework } of items) {
      let homeworkId = homework?.id ?? ''
      const { dueDate, dueTime } = event
      if (checked && status === 'moved') {
        dates.set(homeworkId, { dueDate, dueTime })
        moved++
      } else if (checked) {
        homeworkId = homeworkIdOf(event)
        const { title, notes } = event
        additions.set(courseId, [
          ...(additions.get(courseId) ?? []),
          homeworkSchema.parse({
            id: homeworkId,
            title,
            dueDate,
            dueTime,
            notes,
            groupId: guessGroup(
              semester.courses.find((c) => c.id === courseId)!,
              title,
            ),
          }),
        ])
        added++
      }
      known.set(event.id, { id: event.id, due: dueOf(event), homeworkId })
    }
  }

  return {
    semester: {
      ...semester,
      moodleItems: [...known.values()],
      courses: semester.courses.map((course) => ({
        ...course,
        homework: [
          ...course.homework.map((hw) => ({ ...hw, ...dates.get(hw.id) })),
          ...(additions.get(course.id) ?? []),
        ],
      })),
    },
    groups,
    added,
    moved,
  }
}
