import { cn } from '@/lib/cn'

/**
 * A bar for a value whose number is written next to it, so it is hidden from
 * screen readers. It takes the course's color inside `course-colors`.
 */
export function Meter({
  value,
  max,
  inCourseColor = false,
}: {
  value: number
  max: number
  inCourseColor?: boolean
}) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  return (
    <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-inset">
      <span
        className={cn('block h-full rounded-full', inCourseColor ? 'bg-course' : 'bg-accent')}
        style={{ width: `${share * 100}%` }}
      />
    </span>
  )
}
