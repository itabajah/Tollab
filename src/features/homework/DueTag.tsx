import type { Homework } from '@/domain/model'
import { cn } from '@/lib/cn'
import { dueText, type DueTone } from './dueText'

const toneClass: Record<DueTone, string> = {
  late: 'rounded-control bg-error-bg px-2.5 py-1 text-error-text',
  soon: 'rounded-control bg-warning-bg px-2.5 py-1 text-warning-text',
  plain: 'text-ink-muted',
}

export function DueTag({ homework, now }: { homework: Homework; now: Date }) {
  const { text, tone } = dueText(homework, now)
  return <span className={cn('ms-auto shrink-0 text-sm font-medium', toneClass[tone])}>{text}</span>
}
