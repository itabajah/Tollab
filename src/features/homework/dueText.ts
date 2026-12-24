import type { Homework } from '@/domain/model'
import { isOverdue } from '@/domain/homework'
import { daysUntil, formatDay, parseYmd } from '@/lib/dates'
import { t } from '@/lib/i18n'

export type DueTone = 'late' | 'soon' | 'plain'

/** When a piece of homework is due, the way a person would say it. */
export function dueText(homework: Homework, now: Date): { text: string; tone: DueTone } {
  if (homework.completed) return { text: t.homework.due.done, tone: 'plain' }
  const { dueDate, dueTime } = homework
  const days = daysUntil(dueDate, now)
  if (days === null) return { text: t.homework.due.noDate, tone: 'plain' }
  if (days < 0) return { text: t.homework.due.daysLate(-days), tone: 'late' }
  if (isOverdue(homework, now)) return { text: t.homework.due.lateSince(dueTime), tone: 'late' }
  const at = (day: string) => [day, dueTime].filter(Boolean).join(t.common.comma)
  if (days === 0) return { text: at(t.common.today), tone: 'soon' }
  if (days === 1) return { text: at(t.common.tomorrow), tone: 'soon' }
  const day = days < 7 ? t.dates.weekday(parseYmd(dueDate)!.getDay()) : formatDay(dueDate)
  return { text: at(day), tone: 'plain' }
}
