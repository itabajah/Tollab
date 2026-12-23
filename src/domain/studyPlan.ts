import { formatYmd, parseYmd } from '@/lib/dates'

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
  exams: ReadonlyArray<{ id: string; date: string; hours: number }>
  /** Hours available per weekday, Sunday first. */
  hoursByWeekday: readonly number[]
  daysOff: readonly string[]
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

interface StudyDay {
  date: string
  steps: number
}

function availableDays(input: StudyPlanInput, lastExam: string): StudyDay[] {
  const start = parseYmd(input.from)
  if (!start) return []
  const blocked = new Set([...input.daysOff, ...input.exams.map((e) => e.date)])
  const days: StudyDay[] = []
  for (let offset = 0; ; offset++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset)
    const date = formatYmd(day)
    if (date >= lastExam) return days
    const steps = Math.floor((input.hoursByWeekday[day.getDay()] ?? 0) * STEPS_PER_HOUR)
    if (steps > 0 && !blocked.has(date)) days.push({ date, steps })
  }
}

/** Fills the days backwards with at most `limit` steps a day. */
function fill(
  days: readonly StudyDay[],
  exams: ReadonlyArray<{ id: string; date: string; steps: number }>,
  limit: number,
) {
  const left = new Map(exams.map((e) => [e.id, e.steps]))
  const sessions: PlannedSession[] = []
  for (const day of [...days].reverse()) {
    let free = Math.min(day.steps, limit)
    const today: PlannedSession[] = []
    for (const exam of exams) {
      if (exam.date <= day.date) continue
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
