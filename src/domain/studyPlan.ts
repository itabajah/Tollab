import { collectExams, type ExamNode } from './examMode'
import type { Semester, StudyPlanData, StudySession } from './model'
import { addDays, formatYmd, parseYmd } from '@/lib/dates'

/**
 * Exam study planner: turns "hours each exam needs" and "hours I have each day"
 * into dated study sessions, in half-hour steps.
 *
 * Days are filled backwards from the last exam, always with the nearest exam
 * still ahead, so the day before an exam belongs to that exam. A daily limit,
 * the lowest one at which everything still fits, keeps the load even instead of
 * cramming it into the final days.
 */

export interface StudyPlanInput {
  /** First day that can be planned, YYYY-MM-DD. */
  from: string
  /** `from`: the first day to study for this exam, when that is later. */
  exams: ReadonlyArray<{ id: string; date: string; hours: number; from?: string | undefined }>
  /** Hours available per weekday, Sunday first. */
  hoursByWeekday: readonly number[]
  daysOff: readonly string[]
  /** Hours already studied on a day, taken off what it has left. */
  usedHours?: Readonly<Record<string, number>>
}

export interface PlannedSession {
  examId: string
  date: string
  hours: number
}

export interface StudyPlan {
  sessions: PlannedSession[]
  /** Hours that do not fit before the exam. */
  shortfalls: Array<{ examId: string; hours: number }>
}

const STEPS_PER_HOUR = 2
/** A mistyped year of an exam, such as 2602, must not mean planning for centuries. */
const MAX_DAYS_AHEAD = 730

interface StudyDay {
  date: string
  steps: number
}

function availableDays(input: StudyPlanInput, lastExam: string): StudyDay[] {
  const start = parseYmd(input.from)
  if (!start) return []
  const blocked = new Set([...input.daysOff, ...input.exams.map((e) => e.date)])
  const days: StudyDay[] = []
  for (let offset = 0; offset < MAX_DAYS_AHEAD; offset++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset)
    const date = formatYmd(day)
    if (date >= lastExam) break
    const steps = Math.floor(
      ((input.hoursByWeekday[day.getDay()] ?? 0) - (input.usedHours?.[date] ?? 0)) * STEPS_PER_HOUR,
    )
    if (steps > 0 && !blocked.has(date)) days.push({ date, steps })
  }
  return days
}

/** Fills the days backwards with at most `limit` steps a day. */
function fill(
  days: readonly StudyDay[],
  exams: ReadonlyArray<{ id: string; date: string; steps: number; from: string }>,
  limit: number,
) {
  const left = new Map(exams.map((e) => [e.id, e.steps]))
  const sessions: PlannedSession[] = []
  for (const day of [...days].reverse()) {
    let free = Math.min(day.steps, limit)
    const today: PlannedSession[] = []
    for (const exam of exams) {
      if (exam.date <= day.date || exam.from > day.date) continue
      const steps = Math.min(free, left.get(exam.id) ?? 0)
      if (steps === 0) continue
      today.push({ examId: exam.id, date: day.date, hours: steps / STEPS_PER_HOUR })
      left.set(exam.id, (left.get(exam.id) ?? 0) - steps)
      free -= steps
    }
    sessions.unshift(...today)
  }
  return { sessions, left }
}

export function planStudy(input: StudyPlanInput): StudyPlan {
  const needs = input.exams.map((e) => ({
    id: e.id,
    date: e.date,
    from: e.from ?? '',
    steps: Math.max(0, Math.ceil(e.hours * STEPS_PER_HOUR)),
  }))
  const exams = needs
    .filter((e) => parseYmd(e.date) !== null)
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1))
  const lastExam = exams[exams.length - 1]?.date

  const days = lastExam === undefined ? [] : availableDays(input, lastExam)
  const maxLimit = Math.max(0, ...days.map((d) => d.steps))
  let best = fill(days, exams, maxLimit)
  const missing = (result: typeof best) => [...result.left.values()].reduce((a, b) => a + b, 0)
  const unavoidable = missing(best)
  for (let limit = maxLimit - 1; limit > 0; limit--) {
    const lighter = fill(days, exams, limit)
    if (missing(lighter) > unavoidable) break
    best = lighter
  }

  const shortfalls = needs
    .map((e) => ({ examId: e.id, hours: (best.left.get(e.id) ?? e.steps) / STEPS_PER_HOUR }))
    .filter((s) => s.hours > 0)
  return { sessions: best.sessions, shortfalls }
}

/**
 * Makes the saved plan fit today: finished sessions stay, everything still to
 * study is planned anew from `today`, so the hours of a missed session move
 * forward. `exams` are all exams of the semester, passed ones included.
 */
export function replan(
  plan: StudyPlanData,
  exams: ReadonlyArray<{ id: string; date: string; from?: string | undefined }>,
  today: string,
): { plan: StudyPlanData; shortfalls: StudyPlan['shortfalls'] } {
  const known = new Set(exams.map((e) => e.id))
  const done = plan.sessions.filter((s) => s.done && known.has(s.examId))
  const sum = (sessions: readonly StudySession[]) =>
    sessions.reduce((total, s) => total + s.hours, 0)

  const ahead = exams
    .filter((e) => e.date > today)
    .map((e) => ({
      ...e,
      hours: (plan.hours[e.id] ?? 0) - sum(done.filter((s) => s.examId === e.id)),
    }))
  const usedHours: Record<string, number> = {
    [today]: sum(done.filter((s) => s.date === today)),
  }
  const sessions: PlannedSession[] = []
  const shortfalls: StudyPlan['shortfalls'] = []
  // Apart, so that a heavy exam period doesn't raise the daily load before a midterm.
  for (const group of [ahead.filter((e) => !e.from), ahead.filter((e) => e.from)]) {
    const part = planStudy({
      from: today,
      exams: group,
      hoursByWeekday: plan.hoursByWeekday,
      daysOff: [...plan.daysOff, ...exams.map((e) => e.date)],
      usedHours,
    })
    for (const { date, hours } of part.sessions) usedHours[date] = (usedHours[date] ?? 0) + hours
    sessions.push(...part.sessions)
    shortfalls.push(...part.shortfalls)
  }

  // One id per exam and day, so two devices that plan the same day agree.
  const taken = new Set(done.map((s) => s.id))
  const planned = sessions.map((session): StudySession => {
    const base = `${session.examId}@${session.date}`
    let id = base
    for (let n = 2; taken.has(id); n++) id = `${base}#${n}`
    return { id, ...session, done: false }
  })
  return {
    plan: {
      ...plan,
      hours: Object.fromEntries(Object.entries(plan.hours).filter(([id]) => known.has(id))),
      sessions: [...done, ...planned].sort((a, b) =>
        a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
      ),
    },
    shortfalls,
  }
}

export interface SemesterStudy {
  /** The saved plan, brought up to date. */
  plan: StudyPlanData
  shortfalls: StudyPlan['shortfalls']
  /** Exams of the user's plan still ahead. */
  exams: ExamNode[]
  /** First day of studying for the exams after classes; '' when nothing says. */
  finalsFrom: string
}

/**
 * The study plan as it stands on a day. It follows from the saved hours and
 * finished sessions alone, so it is never saved just for looking at it, and
 * every device shows the same one.
 */
export function semesterStudy(semester: Semester, today: string): SemesterStudy {
  const { studyPlan, endDate, hiddenExamIds } = semester
  const hidden = new Set(hiddenExamIds)
  const lastClass = parseYmd(endDate)
  const finalsFrom = studyPlan.finalsFrom || (lastClass ? formatYmd(addDays(lastClass, 1)) : '')
  const all = collectExams(semester, { includeHidden: true })
  const { plan, shortfalls } = replan(
    studyPlan,
    all.map(({ id, date, kind }) => ({
      id,
      // An exam left out keeps its hours and finished sessions, but gets no new ones.
      date: hidden.has(id) ? '' : date,
      from: (endDate ? date > endDate : kind === 'course') ? finalsFrom : undefined,
    })),
    today,
  )
  return {
    plan,
    shortfalls,
    exams: all.filter((exam) => !hidden.has(exam.id) && exam.date > today),
    finalsFrom,
  }
}

/** The plan with a session finished; it may be one that is not planned any more. */
export function finishSession(
  plan: StudyPlanData,
  session: Omit<StudySession, 'done'>,
): StudyPlanData {
  const others = plan.sessions.filter((s) => s.id !== session.id)
  return { ...plan, sessions: [...others, { ...session, done: true }] }
}

export function reopenSession(plan: StudyPlanData, sessionId: string): StudyPlanData {
  return { ...plan, sessions: plan.sessions.filter((s) => s.id !== sessionId) }
}
