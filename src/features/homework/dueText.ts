import type { Homework } from '@/domain/model'
import { isOverdue } from '@/domain/homework'
import { daysUntil, formatDay, parseYmd, WEEKDAY_NAMES } from '@/lib/dates'

export type DueTone = 'late' | 'soon' | 'plain'

/** When a piece of homework is due, the way a person would say it. */
export function dueText(homework: Homework, now: Date): { text: string; tone: DueTone } {
  if (homework.completed) return { text: 'Done', tone: 'plain' }
  const { dueDate, dueTime } = homework
  const days = daysUntil(dueDate, now)
  if (days === null) return { text: 'No date', tone: 'plain' }
  if (days < 0) return { text: days === -1 ? '1 day late' : `${-days} days late`, tone: 'late' }
  if (isOverdue(homework, now)) return { text: `Late since ${dueTime}`, tone: 'late' }
  const at = dueTime ? `, ${dueTime}` : ''
  if (days === 0) return { text: `Today${at}`, tone: 'soon' }
  if (days === 1) return { text: `Tomorrow${at}`, tone: 'soon' }
  const day = days < 7 ? WEEKDAY_NAMES[parseYmd(dueDate)!.getDay()] : formatDay(dueDate)
  return { text: `${day}${at}`, tone: 'plain' }
}
