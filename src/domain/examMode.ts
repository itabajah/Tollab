import { examNodeId, midtermNodeId, type Moed } from '@/domain/ids'
import { VALIDATION_LIMITS, type Semester } from '@/domain/model'
import {
  DATE_LIMITS,
  daysBetween,
  daysUntil as ymdDaysUntil,
  formatYmd,
  parseYmd,
} from '@/lib/dates'
import { t } from '@/lib/i18n'

// ---------------------------------------------------------------------------
// Exam collection & sort
// ---------------------------------------------------------------------------

export type MoedFilter = 'all' | 'A' | 'B' | 'midterm'

export interface ExamNode {
  /** From `examNodeId` or `midtermNodeId`; a custom exam has its own id. */
  id: string
  kind: 'course' | 'midterm' | 'custom'
  courseId: string | null
  name: string
  /** 'Moed A', 'Midterm' or 'Midterm, Moed B' in the current language; the user's label (may be '') for custom. */
  label: string
  /** Valid YYYY-MM-DD (invalid dates never produce nodes). */
  date: string
  /** Course color, or the custom exam's color ('' lets the renderer fall back). */
  color: string
  /** Of a final exam only. */
  moed: Moed | null
  midtermId: string | null
  /** 'HH:MM', or '' when unknown. */
  start: string
  end: string
}

/** Its name with its label, as plain text. */
export const examTitle = ({ name, label }: Pick<ExamNode, 'name' | 'label'>) =>
  [name, label].filter(Boolean).join(t.common.comma)

export interface CollectExamsOptions {
  moedFilter?: MoedFilter
  includeHidden?: boolean
}

const KIND_ORDER = { course: 0, midterm: 1, custom: 2 } as const

/**
 * Legacy sort: ascending by date; same date puts course exams before custom,
 * Moed A before Moed B within one course, then falls back to name order.
 */
function compareExamNodes(a: ExamNode, b: ExamNode): number {
  // Valid ymd strings compare lexicographically in chronological order.
  if (a.date !== b.date) return a.date < b.date ? -1 : 1
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
  if (a.kind === 'course' && a.courseId === b.courseId && a.moed !== b.moed) {
    return a.moed === 'A' ? -1 : 1
  }
  return a.name.localeCompare(b.name)
}

/**
 * Collects all exam nodes for a semester (course Moed A/B, midterms, custom exams),
 * skipping empty/invalid dates, excluding `semester.hiddenExamIds` (unless
 * `includeHidden`), optionally filtering (a custom exam only matches
 * 'all'), and sorting ascending by date with legacy tie-breaks.
 */
export function collectExams(semester: Semester, opts: CollectExamsOptions = {}): ExamNode[] {
  const includeHidden = opts.includeHidden === true
  const moedFilter = opts.moedFilter ?? 'all'
  const hidden = new Set(semester.hiddenExamIds)
  const nodes: ExamNode[] = []

  for (const course of semester.courses) {
    const moeds: Array<[Moed, string]> = [
      ['A', course.exams.moedA],
      ['B', course.exams.moedB],
    ]
    for (const [moed, date] of moeds) {
      if (!parseYmd(date)) continue
      const id = examNodeId(course.id, moed)
      if (hidden.has(id) && !includeHidden) continue
      nodes.push({
        id,
        kind: 'course',
        courseId: course.id,
        name: course.name,
        label: t.exam.moed(moed),
        date,
        color: course.color,
        moed,
        midtermId: null,
        start: course.exams[`moed${moed}Start`],
        end: course.exams[`moed${moed}End`],
      })
    }
    for (const midterm of course.midterms) {
      if (!parseYmd(midterm.date)) continue
      const id = midtermNodeId(course.id, midterm.id)
      if (hidden.has(id) && !includeHidden) continue
      nodes.push({
        id,
        kind: 'midterm',
        courseId: course.id,
        name: course.name,
        label: midterm.moed === 'A' ? t.exam.midterm : t.exam.midtermMoed(midterm.moed),
        date: midterm.date,
        color: course.color,
        moed: null,
        midtermId: midterm.id,
        start: midterm.start,
        end: midterm.end,
      })
    }
  }

  for (const exam of semester.customExams) {
    if (!parseYmd(exam.date)) continue
    if (hidden.has(exam.id) && !includeHidden) continue
    nodes.push({
      id: exam.id,
      kind: 'custom',
      courseId: null,
      name: exam.name,
      label: exam.label,
      date: exam.date,
      color: exam.color,
      moed: null,
      midtermId: null,
      start: '',
      end: '',
    })
  }

  nodes.sort(compareExamNodes)

  if (moedFilter === 'all') return nodes
  return nodes.filter((node) =>
    moedFilter === 'midterm' ? node.kind === 'midterm' : node.moed === moedFilter,
  )
}

// ---------------------------------------------------------------------------
// View-mode decision
// ---------------------------------------------------------------------------

/** Hand-added exams this close to the period belong to it. */
const LEAD_DAYS = 14

/** Course exams further apart than this belong to different exam periods. */
const PERIOD_GAP_DAYS = 35

/**
 * First and last day of the exam period, or null when there are no exams.
 *
 * Not every exam is part of it: midterms the user added, and exams of courses
 * that last half a semester, are taken while classes go on. The period is the
 * last run of course exams, where Moed A and B of one course always go together.
 * An exam added by hand counts when it is close to that run, or when there are
 * no course exams at all.
 */
export function getExamWindow(nodes: readonly ExamNode[]): { first: string; last: string } | null {
  const courseNodes = nodes.filter((node) => node.kind === 'course')
  const customNodes = nodes.filter((node) => node.kind === 'custom')

  // Walks back from the last exam for as long as the next one is close enough.
  const lastRun = (run: readonly ExamNode[], gap: number) => {
    const sorted = [...run].sort((a, b) => (a.date < b.date ? 1 : -1))
    if (!sorted[0]) return null
    const window = { first: sorted[0].date, last: sorted[0].date }
    const inWindow = new Set<string | null>()
    for (const node of sorted) {
      const sameCourse = node.courseId !== null && inWindow.has(node.courseId)
      if (!sameCourse && daysApart(node.date, window.first) > gap) continue
      window.first = node.date
      inWindow.add(node.courseId)
    }
    return window
  }

  const window = lastRun(courseNodes, PERIOD_GAP_DAYS)
  if (!window) return lastRun(customNodes, LEAD_DAYS)
  // Nearest first on both sides, so close exams can chain.
  const customDates = customNodes.map((node) => node.date).sort()
  for (const date of [...customDates].reverse()) {
    if (date < window.first && daysApart(date, window.first) <= LEAD_DAYS) {
      window.first = date
    }
  }
  for (const date of customDates) {
    if (date > window.last && daysApart(window.last, date) <= LEAD_DAYS) {
      window.last = date
    }
  }
  return window
}

/** From two weeks before the exam period until its last exam, the exams come first. */
export function isExamSeason(semester: Semester, today: Date): boolean {
  const window = getExamWindow(collectExams(semester))
  if (!window) return false
  const ymd = formatYmd(today)
  return daysApart(ymd, window.first) <= LEAD_DAYS && ymd <= window.last
}

/** Calendar days from one ymd to a later one. */
function daysApart(from: string, to: string): number {
  const [a, b] = [parseYmd(from), parseYmd(to)]
  return a && b ? daysBetween(a, b) : 0
}

// ---------------------------------------------------------------------------
// State annotation
// ---------------------------------------------------------------------------

export type ExamNodeState = 'passed' | 'today' | 'upcoming'

export interface AnnotatedExamNode extends ExamNode {
  state: ExamNodeState
  /** True on exactly one node: the first that has not passed. */
  isNext: boolean
  /** Signed calendar days from today (negative = passed, NaN = unparseable). */
  daysUntil: number
}

/**
 * Annotates sorted nodes with a lifecycle state derived from daysUntil
 * (<0 passed, 0 today, >0 upcoming) and marks the single "next" exam.
 */
export function annotateExamStates(nodes: readonly ExamNode[], today: Date): AnnotatedExamNode[] {
  let nextAssigned = false
  return nodes.map((node) => {
    // NaN comparisons are all false, so an unparseable date lands in
    // 'upcoming' — matching the legacy behavior for defensive inputs.
    const days = ymdDaysUntil(node.date, today) ?? Number.NaN
    const state: ExamNodeState = days < 0 ? 'passed' : days === 0 ? 'today' : 'upcoming'
    const isNext = !nextAssigned && state !== 'passed'
    if (isNext) nextAssigned = true
    return { ...node, state, isNext, daysUntil: days }
  })
}

// ---------------------------------------------------------------------------
// Roadmap
// ---------------------------------------------------------------------------

/** One day on the roadmap. */
export interface RoadmapStop {
  date: string
  /** More than one when exams share the day. */
  exams: AnnotatedExamNode[]
  /** Two of them have hours that overlap. */
  clash: boolean
  daysUntil: number
  /** Counted from 1. */
  row: number
  column: number
  /** The way to the next stop; null for the last one. */
  next: { days: number; direction: 'forward' | 'back' | 'down' } | null
}

/** Exam days this close together leave little time to study. */
export const TIGHT_GAP_DAYS = 2

const clashes = (exams: readonly ExamNode[]) =>
  exams.some((a, i) =>
    exams
      .slice(i + 1)
      .some((b) => a.start && a.end && b.start && b.end && a.start < b.end && b.start < a.end),
  )

/**
 * Lays the exam days out as one winding road: the first row runs forward, the
 * second back, and so on, so every stop is next to the one after it. The stops
 * themselves stay in order of date.
 */
export function roadmapStops(nodes: readonly AnnotatedExamNode[], columns: number): RoadmapStop[] {
  const days: AnnotatedExamNode[][] = []
  for (const node of nodes) {
    const last = days.at(-1)
    if (last?.[0]?.date === node.date) last.push(node)
    else days.push([node])
  }
  return days.map((exams, i) => {
    const { date, daysUntil } = exams[0]!
    const row = Math.floor(i / columns)
    const place = i % columns
    const back = row % 2 === 1
    const after = days[i + 1]?.[0]
    return {
      date,
      exams,
      clash: clashes(exams),
      daysUntil,
      row: row + 1,
      column: back ? columns - place : place + 1,
      next: after
        ? {
            days: daysApart(date, after.date),
            direction: place === columns - 1 ? 'down' : back ? 'back' : 'forward',
          }
        : null,
    }
  })
}

// ---------------------------------------------------------------------------
// Custom exam validation
// ---------------------------------------------------------------------------

export interface CustomExamInput {
  name: string
  label: string
  date: string
}

export interface CustomExamErrors {
  name?: string
  label?: string
  date?: string
}

/**
 * Validates custom-exam form input: name required (<= 100 chars after trim),
 * label optional (<= 30 chars), date required and a real calendar day.
 */
export function validateCustomExam(input: CustomExamInput): {
  valid: boolean
  errors: CustomExamErrors
} {
  const errors: CustomExamErrors = {}
  const name = input.name.trim()
  if (!name) {
    errors.name = t.exam.errors.name
  } else if (name.length > VALIDATION_LIMITS.COURSE_NAME_MAX) {
    errors.name = t.exam.errors.nameTooLong(VALIDATION_LIMITS.COURSE_NAME_MAX)
  }
  if (input.label.trim().length > VALIDATION_LIMITS.CUSTOM_EXAM_LABEL_MAX) {
    errors.label = t.exam.errors.labelTooLong(VALIDATION_LIMITS.CUSTOM_EXAM_LABEL_MAX)
  }
  const date = input.date.trim()
  if (!parseYmd(date) || date < DATE_LIMITS.min || date > DATE_LIMITS.max) {
    errors.date = t.exam.errors.date
  }
  return { valid: Object.keys(errors).length === 0, errors }
}

// ---------------------------------------------------------------------------
// Hide / restore (pure; store integration happens elsewhere)
// ---------------------------------------------------------------------------

/**
 * Hides a node from the roadmap (non-destructive: never touches exam data).
 * Returns a new array; unchanged content when the id is empty or already hidden.
 */
export function hideExam(hiddenIds: readonly string[], nodeId: string): string[] {
  if (!nodeId || hiddenIds.includes(nodeId)) return [...hiddenIds]
  return [...hiddenIds, nodeId]
}

/** Restores a previously hidden node. Returns a new array without the id. */
export function restoreExam(hiddenIds: readonly string[], nodeId: string): string[] {
  return hiddenIds.filter((id) => id !== nodeId)
}
