import type { Course, ScheduleSlot, Semester } from '@/domain/model'
import { hasClassesOn } from '@/domain/semester'
import { semesterPhase } from '@/domain/semesterPhase'
import { addDays, formatYmd, hhmmToMinutes } from '@/lib/dates'

/** One class on one date, as opposed to the weekly slot it comes from. */
export interface Meeting {
  course: Course
  slot: ScheduleSlot
  start: Date
  end: Date
}

const at = (date: Date, minutes: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, minutes)

/** Whether the weekly classes take place on this date: not on days off, nor in the exam period. */
export function classesHappen(semester: Semester, date: Date): boolean {
  return semesterPhase(semester, date) === 'classes' && hasClassesOn(semester, formatYmd(date))
}

/** The classes that begin on this date, in order. */
export function meetingsOn(semester: Semester, date: Date): Meeting[] {
  if (!classesHappen(semester, date)) return []
  const meetings: Meeting[] = []
  for (const course of semester.courses) {
    for (const slot of course.schedule) {
      // An import can hold an empty class; it is not one that lasts a day.
      if (slot.day !== date.getDay() || slot.start === slot.end) continue
      const start = hhmmToMinutes(slot.start)
      const end = hhmmToMinutes(slot.end)
      // An end before the start is on the next day.
      const endDate = end < start ? addDays(date, 1) : date
      meetings.push({ course, slot, start: at(date, start), end: at(endDate, end) })
    }
  }
  return meetings.sort((a, b) => a.start.getTime() - b.start.getTime())
}

/** The class in session, also one that began last night. The one that began last wins. */
export function currentMeeting(semester: Semester, now: Date): Meeting | null {
  const recent = [...meetingsOn(semester, addDays(now, -1)), ...meetingsOn(semester, now)]
  return recent.filter((m) => m.start <= now && now < m.end).at(-1) ?? null
}

/** Today's classes that haven't begun. */
export function laterToday(semester: Semester, now: Date): Meeting[] {
  return meetingsOn(semester, now).filter((m) => m.start > now)
}

/** The next day that has classes, tomorrow to a week from now. */
export function nextDayWithClasses(
  semester: Semester,
  now: Date,
): { date: Date; meetings: Meeting[] } | null {
  for (let days = 1; days <= 7; days++) {
    const date = addDays(now, days)
    const meetings = meetingsOn(semester, date)
    if (meetings.length > 0) return { date, meetings }
  }
  return null
}

/** A course's class in session, or else its next one within a week. */
export function courseMeeting(
  semester: Semester,
  courseId: string,
  now: Date,
): { meeting: Meeting; live: boolean } | null {
  for (let days = -1; days <= 7; days++) {
    const meeting = meetingsOn(semester, addDays(now, days)).find(
      (m) => m.course.id === courseId && m.end > now,
    )
    if (meeting) return { meeting, live: meeting.start <= now }
  }
  return null
}

export const minutesBetween = (from: Date, to: Date) =>
  Math.ceil((to.getTime() - from.getTime()) / 60_000)
