import type { ScheduleSlot } from '@/domain/model'
import { t } from '@/lib/i18n'

/** What to call a class; '' when nobody said what it is. */
export function classTypeName(slot: Pick<ScheduleSlot, 'type' | 'title'>): string {
  return slot.type === 'other' ? slot.title : t.classTypes[slot.type]
}

/** "Lecture 10": the type with its lesson number, '' when neither is known. */
export const classLabel = (slot: Pick<ScheduleSlot, 'type' | 'title' | 'number'>) =>
  [classTypeName(slot), slot.number].filter(Boolean).join(' ')
