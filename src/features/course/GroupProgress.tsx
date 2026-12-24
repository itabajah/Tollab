import type { Course, HomeworkGroup } from '@/domain/model'
import { groupProgress } from '@/domain/homeworkGroups'
import { Meter } from '@/components/ui/Meter'
import { t } from '@/lib/i18n'

const short = (value: number) => String(Number(value.toFixed(1)))

/** How far one kind of homework is: "7 of 10 handed in", a bar, and what it is worth so far. */
export function GroupProgress({
  course,
  group,
  now,
}: {
  course: Course
  group: HomeworkGroup
  now: Date
}) {
  const { done, required, needed, canSkip, mark, marks, points } = groupProgress(course, group, now)
  const left =
    needed === null
      ? null
      : needed === 0
        ? t.magen.enough
        : [t.magen.needed(needed), canSkip === null ? '' : t.magen.canSkip(canSkip)]
            .filter(Boolean)
            .join(t.common.comma)
  const worth = [
    group.weight === null ? '' : t.magen.worth(group.weight),
    group.rule ? t.magen.rules[group.rule] : '',
  ].filter(Boolean)

  return (
    <span className="block text-sm text-ink-muted">
      <span className="flex flex-wrap items-baseline justify-between gap-x-4 text-body">
        <bdi className="min-w-0 font-medium break-words text-ink">{group.name}</bdi>
        <span className="text-ink">
          {required === null ? t.magen.done(done) : t.magen.doneOf(done, required)}
        </span>
      </span>
      {required === null ? null : (
        <span className="my-1.5 block">
          <Meter value={done} max={required} inCourseColor />
        </span>
      )}
      {left ? <span className="block">{left}</span> : null}
      {worth.length > 0 ? <span className="block">{worth.join(t.common.comma)}</span> : null}
      {mark === null ? null : (
        <span className="block">{t.magen.markSoFar(short(mark), marks)}</span>
      )}
      {points === null || !group.weight ? null : (
        <span className="block">{t.magen.points(short(points), group.weight)}</span>
      )}
    </span>
  )
}
