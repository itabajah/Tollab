import type { Course, HomeworkSort } from '@/domain/model'
import { sortHomework } from '@/domain/homework'
import { useAppActions } from '@/hooks/session'
import { AddRow, EmptyNote, Rows, Section, TextButton } from '@/components/ui/Section'
import { OptionGroup, OptionsMenu } from '@/components/ui/OptionsMenu'
import { HomeworkRow } from '@/features/homework/HomeworkRow'
import { t } from '@/lib/i18n'

const SORTS: readonly HomeworkSort[] = [
  'date_asc',
  'date_desc',
  'incomplete_first',
  'completed_first',
  'name_asc',
  'manual',
]

export function HomeworkSection({
  course,
  now,
  focusId,
  onAdd,
}: {
  course: Course
  now: Date
  focusId: string | undefined
  onAdd: () => void
}) {
  const { setHomeworkSort, setShowCompletedHomework, moveHomework } = useAppActions()
  const sorted = sortHomework(course.homework, course.homeworkSort)
  const done = sorted.filter((hw) => hw.completed)
  const open = sorted.length - done.length
  // The nearest-first order is a to-do list, so finished work goes below it.
  const ordered =
    course.homeworkSort === 'date_asc' ? [...sorted.filter((hw) => !hw.completed), ...done] : sorted
  const visible = ordered.filter(
    (hw) => course.showCompletedHomework || !hw.completed || hw.id === focusId,
  )

  return (
    <Section
      title={t.homework.title}
      note={open > 0 ? t.homework.open(open) : done.length > 0 ? t.homework.allDone : null}
      action={
        sorted.length > 1 ? (
          <OptionsMenu label={t.homework.options}>
            <OptionGroup
              label={t.homework.order}
              value={course.homeworkSort}
              options={SORTS.map((value) => ({ value, label: t.homework.sorts[value] }))}
              onChange={(sort) => setHomeworkSort(course.id, sort)}
            />
          </OptionsMenu>
        ) : null
      }
    >
      {sorted.length === 0 ? <EmptyNote>{t.homework.none}</EmptyNote> : null}
      <Rows>
        {visible.map((hw) => (
          <HomeworkRow
            key={hw.id}
            course={course}
            homework={hw}
            now={now}
            highlight={hw.id === focusId}
            onMove={
              course.homeworkSort === 'manual'
                ? (delta) => moveHomework(course.id, hw.id, delta)
                : undefined
            }
          />
        ))}
      </Rows>
      {done.length > 0 ? (
        <TextButton
          onClick={() => setShowCompletedHomework(course.id, !course.showCompletedHomework)}
        >
          {course.showCompletedHomework ? t.common.hideDone : t.common.showDone(done.length)}
        </TextButton>
      ) : null}
      <AddRow onClick={onAdd}>{t.homework.add}</AddRow>
    </Section>
  )
}
