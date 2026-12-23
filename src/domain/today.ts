import type { Course, Homework, Semester } from '@/domain/model'
import { collectExams, type ExamNode } from '@/domain/examMode'
import { isOverdue, sortHomework } from '@/domain/homework'
import {
  currentMeeting,
  laterToday,
  meetingsOn,
  minutesBetween,
  type Meeting,
} from '@/domain/meetings'
import { pickQuip, type QuipKind } from '@/domain/quips'
import { semesterPhase } from '@/domain/semesterPhase'
import { daysUntil, formatClock, formatYmd } from '@/lib/dates'
import { t } from '@/lib/i18n'

export interface UpcomingExam {
  exam: ExamNode
  /** 0 = today. */
  days: number
}

/** The one thing the top of Today is about. */
export type Headline =
  | { kind: 'class'; meeting: Meeting; minutesLeft: number; elapsed: number }
  | { kind: 'nextClass'; meeting: Meeting; minutes: number }
  | { kind: 'exam'; exam: ExamNode; days: number }
  | { kind: 'noMoreClasses' }
  | { kind: 'noClassesToday' }
  | { kind: 'noClassTimes' }
  | { kind: 'before'; startDate: string }
  | { kind: 'noMoreExams' }
  | { kind: 'over' }

/** Exams of the user's plan from today on. */
export function upcomingExams(semester: Semester, now: Date): UpcomingExam[] {
  return collectExams(semester).flatMap((exam) => {
    const days = daysUntil(exam.date, now)
    return days !== null && days >= 0 ? [{ exam, days }] : []
  })
}

export function headline(semester: Semester, now: Date): Headline {
  const time = formatClock(now)
  const next = upcomingExams(semester, now).find(
    // A midterm that is over leaves the rest of the day to the classes.
    ({ exam, days }) => !(days === 0 && exam.kind === 'midterm' && exam.end && exam.end <= time),
  )
  // An exam today matters more than the classes around it.
  if (next?.days === 0) return { kind: 'exam', ...next }

  switch (semesterPhase(semester, now)) {
    case 'before':
      return { kind: 'before', startDate: semester.startDate }
    case 'exams':
      return next ? { kind: 'exam', ...next } : { kind: 'noMoreExams' }
    case 'over':
      return { kind: 'over' }
    case 'classes': {
      if (semester.courses.every((c) => c.schedule.length === 0)) return { kind: 'noClassTimes' }
      const meeting = currentMeeting(semester, now)
      if (meeting) {
        const length = meeting.end.getTime() - meeting.start.getTime()
        return {
          kind: 'class',
          meeting,
          minutesLeft: minutesBetween(now, meeting.end),
          elapsed: (now.getTime() - meeting.start.getTime()) / length,
        }
      }
      const later = laterToday(semester, now)[0]
      if (later) {
        return { kind: 'nextClass', meeting: later, minutes: minutesBetween(now, later.start) }
      }
      const hadClasses = meetingsOn(semester, now).length > 0
      return { kind: hadClasses ? 'noMoreClasses' : 'noClassesToday' }
    }
  }
}

function quipKind(head: Headline, now: Date, todo: readonly TodoItem[]): QuipKind {
  switch (head.kind) {
    case 'class':
      return 'class_now'
    case 'nextClass':
      return head.minutes <= 15 ? 'class_soon' : 'class_next'
    case 'exam':
      if (head.days === 0) return 'exam_today'
      if (head.days === 1) return 'exam_tomorrow'
      return head.days <= 3 ? 'exam_soon' : 'exam'
  }
  if (isLate(now)) return 'late_night'
  // Nothing on the calendar, so the homework that presses gets the remark.
  if (todo.some(({ homework }) => isOverdue(homework, now))) return 'hw_overdue'
  const days = Math.min(...todo.map(({ homework }) => daysUntil(homework.dueDate, now) ?? Infinity))
  if (days === 0) return 'hw_today'
  if (days === 1) return 'hw_tomorrow'
  switch (head.kind) {
    case 'noClassTimes':
      return 'no_schedule'
    case 'noMoreClasses':
      return 'done_today'
    case 'noClassesToday':
      return now.getDay() >= 5 ? 'weekend' : 'no_classes_today'
    default:
      return 'all_clear'
  }
}

const isLate = (now: Date) => now.getHours() >= 23 || now.getHours() < 5

/** The line of humor under the facts. It changes every 15 minutes, not on every tick. */
export function headlineQuip(head: Headline, now: Date, todo: readonly TodoItem[]): string {
  const quarter = Math.floor(now.getMinutes() / 15)
  return pickQuip(
    quipKind(head, now, todo),
    {
      time: formatClock(now),
      late: isLate(now) ? '1' : '',
      start: head.kind === 'nextClass' ? head.meeting.slot.start : '',
    },
    `${formatYmd(now)} ${now.getHours()}.${quarter}`,
  )
}

export interface TodoItem {
  course: Course
  homework: Homework
}

/** Open homework of all courses, nearest first, without a date last. */
export function openHomework(semester: Semester): TodoItem[] {
  return homeworkOfAll(semester, false)
}

/** Finished homework of all courses, latest date first, without a date last. */
export function doneHomework(semester: Semester): TodoItem[] {
  return homeworkOfAll(semester, true)
}

function homeworkOfAll(semester: Semester, completed: boolean): TodoItem[] {
  // Keyed by the object: a repeated import can give two courses the same ids.
  const courseOf = new Map<Homework, Course>()
  for (const course of semester.courses) {
    for (const homework of course.homework) {
      if (homework.completed === completed) courseOf.set(homework, course)
    }
  }
  return sortHomework([...courseOf.keys()], completed ? 'date_desc' : 'date_asc').map(
    (homework) => ({
      course: courseOf.get(homework)!,
      homework,
    }),
  )
}

/** "1 late, 2 due by tomorrow"; the plain count when nothing presses; '' without any. */
export function todoSummary(items: readonly TodoItem[], now: Date): string {
  const late = items.filter(({ homework }) => isOverdue(homework, now)).length
  const soon = items.filter(({ homework }) => {
    const days = daysUntil(homework.dueDate, now)
    return days !== null && days <= 1 && !isOverdue(homework, now)
  }).length
  const parts = [late > 0 ? t.today.late(late) : '', soon > 0 ? t.today.dueByTomorrow(soon) : '']
  return (
    parts.filter(Boolean).join(t.common.comma) ||
    (items.length > 0 ? t.today.open(items.length) : '')
  )
}

export function unwatched(course: Course): number {
  return course.recordings.tabs.reduce(
    (sum, tab) => sum + tab.items.filter((item) => !item.watched).length,
    0,
  )
}
