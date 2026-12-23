import type { ClassType, Course, ScheduleSlot, Semester } from '@/domain/model'
import { classRoom } from '@/domain/course'
import type { Moed } from '@/domain/ids'
import { collectExams } from '@/domain/examMode'
import { hhmmToMinutes, parseYmd, weekRangeFor } from '@/lib/dates'

/**
 * Pure math for the weekly schedule grid.
 *
 * The grid has one column per visible day (in `visibleDays` order) and
 * `ROWS_PER_HOUR` rows per hour (5-minute resolution) from `startHour` to
 * `endHour`. The React calendar component is a dumb renderer over these
 * results (legacy: renderCalendar in render.js).
 */

export interface GridConfig {
  startHour: number
  /** Past 24 when a class runs overnight: it continues below midnight in its own column. */
  endHour: number
  visibleDays: number[]
}

/** End of a class in minutes from its own day's midnight; past 24:00 when it runs overnight. */
function slotEndMinutes(slot: Pick<ScheduleSlot, 'start' | 'end'>): number {
  const end = hhmmToMinutes(slot.end)
  return end < hhmmToMinutes(slot.start) ? end + 24 * 60 : end
}

/**
 * The settings, widened to whatever this week holds. They describe the usual
 * week; an evening or Saturday class outside them must not vanish silently.
 */
export function gridForWeek(semester: Semester, now: Date): GridConfig {
  const { startHour, endHour, visibleDays } = semester.calendarSettings
  const slots = semester.courses.flatMap((course) => course.schedule)
  const everyDay: GridConfig = { startHour, endHour, visibleDays: [0, 1, 2, 3, 4, 5, 6] }
  const eventDays = collectWeekEvents(semester, now, everyDay).map((event) => event.day)
  const hiddenDays = [...slots.map((slot) => slot.day), ...eventDays].filter(
    (day) => !visibleDays.includes(day),
  )
  return {
    startHour: Math.min(startHour, ...slots.map((s) => Math.floor(hhmmToMinutes(s.start) / 60))),
    endHour: Math.max(endHour, ...slots.map((s) => Math.ceil(slotEndMinutes(s) / 60))),
    visibleDays:
      hiddenDays.length > 0
        ? [...new Set([...visibleDays, ...hiddenDays])].sort((a, b) => a - b)
        : visibleDays,
  }
}

/** 5-minute grid resolution. */
export const ROWS_PER_HOUR = 12

const MINUTES_PER_ROW = 60 / ROWS_PER_HOUR

/** Total number of grid rows between startHour and endHour. */
export function gridRowCount(cfg: GridConfig): number {
  return (cfg.endHour - cfg.startHour) * ROWS_PER_HOUR
}

/** 'HH:00' labels for each hour line, including startHour, excluding endHour (24 is 00:00). */
export function hourLabels(cfg: GridConfig): string[] {
  const labels: string[] = []
  for (let h = cfg.startHour; h < cfg.endHour; h++) {
    labels.push(`${String(h % 24).padStart(2, '0')}:00`)
  }
  return labels
}

/** Column index of a weekday within visibleDays; null when the day is hidden. */
export function dayColumnIndex(day: number, cfg: GridConfig): number | null {
  const index = cfg.visibleDays.indexOf(day)
  return index === -1 ? null : index
}

export interface PositionedSlot {
  courseId: string
  courseName: string
  color: string
  location: string
  type: ClassType
  day: number
  column: number
  rowStart: number
  rowSpan: number
  start: string
  end: string
  /** 0-based lane within the column when slots overlap. */
  lane: number
  /** Number of lanes the column is split into for this slot's overlap cluster. */
  laneCount: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Grid placement for a single schedule slot. `rowStart` is a 1-based grid row;
 * times are rounded outward to the 5-minute grid (start floored, end ceiled)
 * and clamped into the visible hour range. Returns null when the day is hidden
 * or the slot lies fully outside the visible hours.
 */
export function positionSlot(
  slot: Pick<ScheduleSlot, 'day' | 'start' | 'end'>,
  cfg: GridConfig,
): { column: number; rowStart: number; rowSpan: number } | null {
  const column = dayColumnIndex(slot.day, cfg)
  if (column === null) return null

  const rowCount = gridRowCount(cfg)
  if (rowCount <= 0) return null

  const gridStart = cfg.startHour * 60
  const gridEnd = cfg.endHour * 60
  const startMin = hhmmToMinutes(slot.start)
  const endMin = slotEndMinutes(slot)
  if (endMin <= gridStart || startMin >= gridEnd) return null

  const rowStart = clamp(Math.floor((startMin - gridStart) / MINUTES_PER_ROW) + 1, 1, rowCount)
  const rowEnd = clamp(
    Math.ceil((endMin - gridStart) / MINUTES_PER_ROW) + 1,
    rowStart + 1,
    rowCount + 1,
  )
  return { column, rowStart, rowSpan: rowEnd - rowStart }
}

/**
 * Assigns lanes within one column via greedy interval partitioning. Slots are
 * scanned in rowStart order; each takes the first lane that is free at its
 * start row. `laneCount` for every slot in an overlap cluster is the maximum
 * number of concurrent lanes in that cluster (a chain A-B-C where A and C
 * overlap only B yields laneCount 2, with C reusing lane 0).
 */
function assignLanes(columnSlots: PositionedSlot[]): void {
  const sorted = [...columnSlots].sort((a, b) => a.rowStart - b.rowStart)
  const laneEnds: number[] = []
  let cluster: PositionedSlot[] = []
  let clusterEnd = 0

  const closeCluster = () => {
    const laneCount = laneEnds.length
    for (const slot of cluster) slot.laneCount = laneCount
    cluster = []
    laneEnds.length = 0
  }

  for (const slot of sorted) {
    const slotEnd = slot.rowStart + slot.rowSpan
    if (cluster.length > 0 && slot.rowStart >= clusterEnd) closeCluster()

    let lane = laneEnds.findIndex((end) => end <= slot.rowStart)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(slotEnd)
    } else {
      laneEnds[lane] = slotEnd
    }
    slot.lane = lane
    cluster.push(slot)
    clusterEnd = Math.max(clusterEnd, slotEnd)
  }
  closeCluster()
}

/**
 * Positions every schedule slot of every course on the grid (skipping hidden
 * or out-of-range slots) and resolves per-column overlaps into lanes.
 */
export function layoutWeek(courses: readonly Course[], cfg: GridConfig): PositionedSlot[] {
  const positioned: PositionedSlot[] = []
  for (const course of courses) {
    for (const slot of course.schedule) {
      const pos = positionSlot(slot, cfg)
      if (!pos) continue
      positioned.push({
        courseId: course.id,
        courseName: course.name,
        color: course.color,
        location: classRoom(course, slot),
        type: slot.type,
        day: slot.day,
        column: pos.column,
        rowStart: pos.rowStart,
        rowSpan: pos.rowSpan,
        start: slot.start,
        end: slot.end,
        lane: 0,
        laneCount: 1,
      })
    }
  }

  const byColumn = new Map<number, PositionedSlot[]>()
  for (const slot of positioned) {
    const bucket = byColumn.get(slot.column)
    if (bucket) bucket.push(slot)
    else byColumn.set(slot.column, [slot])
  }
  for (const columnSlots of byColumn.values()) assignLanes(columnSlots)

  return positioned
}

/**
 * Position of the current-time line. `rowFraction` is the 0..1 offset within
 * the whole grid. Null when its day is hidden or now is outside
 * [startHour, endHour).
 */
export function nowIndicator(
  now: Date,
  cfg: GridConfig,
): { column: number; rowFraction: number } | null {
  const gridStart = cfg.startHour * 60
  const gridEnd = cfg.endHour * 60
  const sinceMidnight = now.getHours() * 60 + now.getMinutes()
  // In the small hours of a grid that runs past midnight, now is still in yesterday's column.
  const inYesterday = sinceMidnight < gridStart && sinceMidnight + 24 * 60 < gridEnd
  const column = dayColumnIndex((now.getDay() + (inYesterday ? 6 : 0)) % 7, cfg)
  if (column === null) return null

  const minutes = sinceMidnight + (inYesterday ? 24 * 60 : 0)
  if (minutes < gridStart || minutes >= gridEnd) return null

  return { column, rowFraction: (minutes - gridStart) / (gridEnd - gridStart) }
}

interface WeekEventBase {
  day: number
  column: number
  date: string
  color: string
  title: string
}

export type WeekEvent = WeekEventBase &
  (
    | { kind: 'homework'; id: string; courseId: string; courseName: string; completed: boolean }
    /** `courseId`, `moed` and `midtermId` are null for an exam the user added by hand. */
    | {
        kind: 'exam'
        id: string
        courseId: string | null
        courseName: string
        moed: Moed | null
        midtermId: string | null
      }
  )

/**
 * Homework due in the current week plus the exams of the user's plan falling in
 * it — the same ones the exam roadmap shows, so hidden exams stay hidden and
 * custom ones appear. Visible days only, sorted by date then kind (exams before
 * homework on the same day; insertion order otherwise).
 */
export function collectWeekEvents(semester: Semester, now: Date, cfg: GridConfig): WeekEvent[] {
  const events: WeekEvent[] = []
  const week = weekRangeFor(now)

  /** Where a date sits in this week's grid; null when it doesn't. */
  const place = (date: string) => {
    const parsed = parseYmd(date)
    if (!parsed || parsed < week.start || parsed > week.end) return null
    const day = parsed.getDay()
    const column = dayColumnIndex(day, cfg)
    return column === null ? null : { day, column, date }
  }

  for (const exam of collectExams(semester)) {
    const at = place(exam.date)
    if (!at) continue
    events.push({
      ...at,
      kind: 'exam',
      id: exam.id,
      courseId: exam.courseId,
      courseName: exam.name,
      color: exam.color,
      title: exam.label ? `${exam.name} ${exam.label}` : exam.name,
      moed: exam.moed,
      midtermId: exam.midtermId,
    })
  }
  for (const course of semester.courses) {
    for (const hw of course.homework) {
      const at = place(hw.dueDate)
      if (!at) continue
      events.push({
        ...at,
        kind: 'homework',
        id: hw.id,
        courseId: course.id,
        courseName: course.name,
        color: course.color,
        title: hw.title,
        completed: hw.completed,
      })
    }
  }

  // The sort is stable, so exams stay ahead of homework on the same day.
  return events.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1))
}
