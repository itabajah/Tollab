import { isOverdue } from './homework'
import type { Course, Homework, HomeworkGroup } from './model'

/**
 * How far a kind of homework is toward what the course asks for. The rules come
 * from the user, because each course has its own and no public source lists them.
 */
export interface GroupProgress {
  done: number
  /** How many have to be handed in; null when the user hasn't said. */
  required: number | null
  /** How many are still missing; null when `required` is. */
  needed: number | null
  /** How many can still be left out; null without the total. Never negative. */
  canSkip: number | null
  /** Average of the marks that count so far, at most 100; null without marks. */
  mark: number | null
  /** How many marks that average is made of. */
  marks: number
  /**
   * Points of the final grade the marks so far are worth, with nothing for the
   * missing ones; null while the weight, the number or the marks are unknown.
   */
  points: number | null
}

const isDone = (hw: Homework) => hw.completed || (hw.mark ?? 0) > 0

type Grouped = Pick<Course, 'homework' | 'homeworkGroups'>

export const homeworkOf = (course: Grouped, groupId: string) =>
  course.homework.filter((hw) => hw.groupId === groupId)

export function groupProgress(course: Grouped, group: HomeworkGroup, now: Date): GroupProgress {
  const homework = homeworkOf(course, group.id)
  const done = homework.filter(isDone).length + group.doneElsewhere
  const missed = homework.filter((hw) => !isDone(hw) && isOverdue(hw, now)).length
  // Without a number of its own, a course that gives 6 wants all 6.
  const required = group.required ?? group.total

  // Handing in more than needed drops the lowest marks.
  const best = homework
    .flatMap((hw) => (hw.mark === null ? [] : [hw.mark]))
    .sort((a, b) => b - a)
    .slice(0, required || undefined)
  const sum = best.reduce((total, mark) => total + mark, 0)
  return {
    done,
    required,
    needed: required === null ? null : Math.max(0, required - done),
    canSkip:
      group.total === null || required === null
        ? null
        : Math.max(0, group.total - required - missed),
    mark: best.length > 0 ? Math.min(100, sum / best.length) : null,
    marks: best.length,
    points:
      best.length > 0 && required && group.weight !== null
        ? (Math.min(100, sum / required) * group.weight) / 100
        : null,
  }
}

/** A title without its number: "Webwork 7" and "webwork 8" are of one kind. */
const kindOf = (title: string) =>
  title
    .toLowerCase()
    .replace(/[\d\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Whether homework with this title says that it is of the group with this name. */
export function namesGroup(title: string, groupName: string): boolean {
  const name = kindOf(groupName)
  return name !== '' && ` ${kindOf(title)} `.includes(` ${name} `)
}

/**
 * The group new homework belongs to: the one it names, or the one that holds
 * homework of the same kind. '' when that doesn't settle it.
 */
export function guessGroup(course: Grouped, title: string): string {
  const only = (groups: HomeworkGroup[]) => (groups.length === 1 ? groups[0]!.id : '')
  const kind = kindOf(title)
  return (
    only(course.homeworkGroups.filter((group) => namesGroup(title, group.name))) ||
    only(
      course.homeworkGroups.filter(
        ({ id }) => kind !== '' && homeworkOf(course, id).some((hw) => kindOf(hw.title) === kind),
      ),
    )
  )
}

/** The group with this name, however it is written: "HW" and "hw" are the same. */
export const groupNamed = (course: Grouped, name: string) =>
  course.homeworkGroups.find((group) => kindOf(group.name) === kindOf(name))

/** The course's group, or undefined for homework that counts under none. */
export const groupById = (course: Grouped, id: string) =>
  course.homeworkGroups.find((group) => group.id === id)

/** Saves a group and which homework is in it. `inGroup` holds homework ids. */
export function saveGroup(course: Course, group: HomeworkGroup, inGroup: ReadonlySet<string>) {
  const index = course.homeworkGroups.findIndex(({ id }) => id === group.id)
  if (index === -1) course.homeworkGroups.push(group)
  else course.homeworkGroups[index] = group
  for (const hw of course.homework) {
    if (inGroup.has(hw.id)) hw.groupId = group.id
    else if (hw.groupId === group.id) hw.groupId = ''
  }
}

export function removeGroup(course: Course, groupId: string) {
  course.homeworkGroups = course.homeworkGroups.filter(({ id }) => id !== groupId)
  for (const hw of course.homework) if (hw.groupId === groupId) hw.groupId = ''
}
