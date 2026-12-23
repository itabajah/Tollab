import type { ClassType, ScheduleSlot } from '@/domain/model'

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const TYPE_LABELS: Readonly<Record<ClassType, string>> = {
  lecture: 'Lecture',
  tutorial: 'Tutorial',
  lab: 'Lab',
  seminar: 'Seminar',
  project: 'Project',
  other: 'Other',
}

export const formatClassTime = (slot: Pick<ScheduleSlot, 'day' | 'start' | 'end'>) =>
  `${DAY_LABELS[slot.day]} ${slot.start}–${slot.end}`

/** "Lecture 10"; a class of another type goes by its own title, '' when it has none. */
export function classLabel(slot: Pick<ScheduleSlot, 'type' | 'title' | 'number'>): string {
  const type = slot.type === 'other' ? slot.title : TYPE_LABELS[slot.type]
  return [type, slot.number].filter(Boolean).join(' ')
}
