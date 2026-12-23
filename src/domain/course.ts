import type { z } from 'zod'
import {
  courseSchema,
  examDatesSchema,
  scheduleSlotSchema,
  createDefaultRecordingTabs,
  type Course,
  type ExamDates,
  type ScheduleSlot,
  type Settings,
} from './model'
import { newId } from './ids'
import { courseColorFromHue } from './colors'
import { tabLabel } from './recordings'
import { t } from '@/lib/i18n'

/** The editable fields collected by the course form. Exam times and class details may be left out. */
export interface CourseInput {
  name: string
  number: string
  points: string
  lecturer: string
  faculty: string
  location: string
  grade: string
  syllabus: string
  notes: string
  hue: number
  exams: z.input<typeof examDatesSchema>
  schedule: z.input<typeof scheduleSlotSchema>[]
}

/** Course color from a hue, honoring the grayscale theme (legacy buildCourseData). */
export function buildCourseColor(hue: number, colorTheme: Settings['colorTheme']): string {
  return colorTheme === 'mono' ? 'hsl(0, 0%, 50%)' : courseColorFromHue(hue)
}

/** The detail fields the form owns (everything except id/recordings/homework/sorts). */
export function courseDetailFields(input: CourseInput, colorTheme: Settings['colorTheme']) {
  return {
    name: input.name,
    color: buildCourseColor(input.hue, colorTheme),
    number: input.number,
    points: input.points,
    lecturer: input.lecturer,
    faculty: input.faculty,
    location: input.location,
    grade: input.grade,
    syllabus: input.syllabus,
    notes: input.notes,
    exams: input.exams,
    schedule: input.schedule,
  }
}

export function createCourse(input: CourseInput, colorTheme: Settings['colorTheme']): Course {
  return courseSchema.parse({
    id: newId(),
    ...courseDetailFields(input, colorTheme),
    recordings: { tabs: createDefaultRecordingTabs() },
    homework: [],
  })
}

export function createClass(input: z.input<typeof scheduleSlotSchema>): ScheduleSlot {
  return scheduleSlotSchema.parse({ id: newId(), ...input })
}

/** Where a class meets: its own room, or the course's location. */
export function classRoom(course: Pick<Course, 'location'>, slot: ScheduleSlot): string {
  return slot.room || course.location
}

/** Moves exams to other dates. The times of an exam whose date changed no longer hold. */
export function withExamDates(
  exams: ExamDates,
  dates: Pick<ExamDates, 'moedA' | 'moedB'>,
): ExamDates {
  return {
    ...exams,
    ...dates,
    ...(dates.moedA === exams.moedA ? {} : { moedAStart: '', moedAEnd: '' }),
    ...(dates.moedB === exams.moedB ? {} : { moedBStart: '', moedBEnd: '' }),
  }
}

export function moveCourseInList(courses: readonly Course[], id: string, delta: -1 | 1): Course[] {
  const index = courses.findIndex((c) => c.id === id)
  const target = index + delta
  const next = [...courses]
  if (index === -1 || target < 0 || target >= next.length) return next
  ;[next[index], next[target]] = [next[target]!, next[index]!]
  return next
}

export interface Progress {
  id: string
  name: string
  done: number
  total: number
}

/** How far along a course is: its homework, then each group of recordings. Empty lists are left out. */
export function courseProgress(course: Pick<Course, 'homework' | 'recordings'>): Progress[] {
  return [
    {
      id: 'homework',
      name: t.homework.title,
      done: course.homework.filter((hw) => hw.completed).length,
      total: course.homework.length,
    },
    ...course.recordings.tabs.map((tab) => ({
      id: `recordings-${tab.id}`,
      name: tabLabel(tab),
      done: tab.items.filter((item) => item.watched).length,
      total: tab.items.length,
    })),
  ].filter((part) => part.total > 0)
}
