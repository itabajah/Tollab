import type { Course, HomeworkSort } from '@/domain/model'
import { sortHomework } from '@/domain/homework'
import { useAppActions } from '@/hooks/session'
import { AddRow, EmptyNote, Rows, Section, TextButton } from '@/components/ui/Section'
import { OptionGroup, OptionsMenu } from '@/components/ui/OptionsMenu'
import { HomeworkRow } from '@/features/homework/HomeworkRow'

const SORTS: ReadonlyArray<{ value: HomeworkSort; label: string }> = [
  { value: 'date_asc', label: 'Nearest date first' },
  { value: 'date_desc', label: 'Farthest date first' },
  { value: 'incomplete_first', label: 'Not done first' },
  { value: 'completed_first', label: 'Done first' },
  { value: 'name_asc', label: 'Title' },
  { value: 'manual', label: 'My own order' },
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
      title="Homework"
      note={open > 0 ? `${open} open` : done.length > 0 ? 'All done' : null}
      action={
        sorted.length > 1 ? (
          <OptionsMenu label="Homework options">
            <OptionGroup
              label="Order"
              value={course.homeworkSort}
              options={SORTS}
              onChange={(sort) => setHomeworkSort(course.id, sort)}
            />
          </OptionsMenu>
        ) : null
      }
    >
      {sorted.length === 0 ? <EmptyNote>No homework yet.</EmptyNote> : null}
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
          {course.showCompletedHomework ? 'Hide done' : `Show ${done.length} done`}
        </TextButton>
      ) : null}
      <AddRow onClick={onAdd}>Add homework</AddRow>
    </Section>
  )
}
