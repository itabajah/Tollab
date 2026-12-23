import { t } from '@/lib/i18n'

/** "In 5 days", "Tomorrow", "Today", "3 days ago". */
export function countdown(days: number): string {
  if (days === 0) return t.common.today
  if (days === 1) return t.common.tomorrow
  if (days === -1) return t.exams.yesterday
  return days > 0 ? t.exams.inDays(days) : t.exams.daysAgo(-days)
}
