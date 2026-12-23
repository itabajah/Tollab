import type { ClassType, ScheduleSlot } from '@/domain/model'

export const CLASS_TYPE_NAMES: Readonly<Record<ClassType, string>> = {
  lecture: 'Lecture',
  tutorial: 'Tutorial',
  lab: 'Lab',
  seminar: 'Seminar',
  project: 'Project',
  other: 'Other',
}

/** What to call a class; '' when nobody said what it is. */
export function classTypeName(slot: Pick<ScheduleSlot, 'type' | 'title'>): string {
  return slot.type === 'other' ? slot.title : CLASS_TYPE_NAMES[slot.type]
}

/** "Lecture 10": the type with its lesson number, '' when neither is known. */
export const classLabel = (slot: Pick<ScheduleSlot, 'type' | 'title' | 'number'>) =>
  [classTypeName(slot), slot.number].filter(Boolean).join(' ')
