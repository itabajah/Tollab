import { classRoom } from '@/domain/course'
import { collectExams } from '@/domain/examMode'
import { midtermNodeId } from '@/domain/ids'
import type { ClassType, ScheduleSlot, Semester } from '@/domain/model'
import { hhmmToMinutes } from '@/lib/dates'
import type { DatedEvent, WeeklyEvent } from './calendarIcs'

/** Picks what goes from a semester into a calendar file. */

export interface CalendarChoices {
  classes: boolean
  exams: boolean
  midterms: boolean
  homework: boolean
}

export interface SemesterCalendarEvents {
  weekly: WeeklyEvent[]
  dated: DatedEvent[]
  /** Classes were wanted, but without the semester's dates they would repeat forever. */
  missingDates: boolean
}

const TYPE_NAMES: Readonly<Record<ClassType, string>> = {
  lecture: 'Lecture',
  tutorial: 'Tutorial',
  lab: 'Lab',
  seminar: 'Seminar',
  project: 'Project',
  other: '',
}

/** How long before its deadline homework shows up in the calendar. */
const HOMEWORK_MINUTES = 30

const withDetail = (name: string, detail: string) => (detail ? `${name} (${detail})` : name)

function classDetail(slot: ScheduleSlot): string {
  return [TYPE_NAMES[slot.type] || slot.title, slot.number].filter(Boolean).join(' ')
}

/** Homework has only an end. It becomes a short event before it, or all day. */
function homeworkTimes(dueTime: string): Pick<DatedEvent, 'start' | 'end'> {
  const from = dueTime ? hhmmToMinutes(dueTime) - HOMEWORK_MINUTES : -1
  if (from < 0) return { start: '', end: '' }
  const pad = (n: number) => String(n).padStart(2, '0')
  return { start: `${pad(Math.floor(from / 60))}:${pad(from % 60)}`, end: dueTime }
}

export function semesterCalendar(
  semester: Semester,
  choices: CalendarChoices,
): SemesterCalendarEvents {
  const { startDate, endDate, daysOff, courses } = semester
  const missingDates =
    choices.classes && !(startDate && endDate) && courses.some((c) => c.schedule.length > 0)

  const weekly =
    choices.classes && !missingDates
      ? courses.flatMap((course) =>
          course.schedule.map((slot): WeeklyEvent => ({
            uid: `${course.id}-${slot.id}`,
            title: withDetail(course.name, classDetail(slot)),
            location: classRoom(course, slot),
            description: slot.lecturer,
            day: slot.day,
            start: slot.start,
            end: slot.end,
            from: startDate,
            until: endDate,
            daysOff,
          })),
        )
      : []

  const planned = collectExams(semester)
  const exams = planned
    .filter((exam) => exam.kind !== 'midterm')
    .map((exam): DatedEvent => ({
      uid: exam.id,
      title: withDetail(exam.name, exam.label),
      description: '',
      date: exam.date,
      start: exam.start,
      end: exam.end,
    }))
  const inPlan = new Set(planned.map((exam) => exam.id))
  const midterms = courses.flatMap((course) =>
    course.midterms
      .filter((midterm) => inPlan.has(midtermNodeId(course.id, midterm.id)))
      .map((midterm): DatedEvent => ({
        uid: `${course.id}-midterm-${midterm.id}`,
        title: withDetail(course.name, 'Midterm'),
        description: midterm.note,
        date: midterm.date,
        start: midterm.start,
        end: midterm.end,
      })),
  )
  const homework = courses.flatMap((course) =>
    course.homework
      .filter((hw) => hw.dueDate && !hw.completed)
      .map((hw): DatedEvent => ({
        uid: `${course.id}-homework-${hw.id}`,
        title: withDetail(hw.title, course.name),
        description: hw.notes,
        date: hw.dueDate,
        ...homeworkTimes(hw.dueTime),
      })),
  )

  return {
    weekly,
    dated: [
      ...(choices.exams ? exams : []),
      ...(choices.midterms ? midterms : []),
      ...(choices.homework ? homework : []),
    ],
    missingDates,
  }
}
