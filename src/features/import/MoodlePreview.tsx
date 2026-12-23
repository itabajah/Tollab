import { useMemo, useState } from 'react'
import type { Homework, Semester } from '@/domain/model'
import { formatClock, formatDay, formatYmd } from '@/lib/dates'
import { isolate } from '@/lib/bidi'
import { cn } from '@/lib/cn'
import { useNow } from '@/hooks/useNow'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { Field, Select } from '@/components/ui/Field'
import { TextButton } from '@/components/ui/Section'
import {
  applyMoodle,
  type MoodleChoices,
  type MoodleReportItem,
  type MoodleResult,
} from '@/services/importers/applyMoodle'
import type { MoodleCalendar } from '@/services/importers/moodle'

const dueText = ({ dueDate, dueTime }: Pick<Homework, 'dueDate' | 'dueTime'>) =>
  dueDate ? `${formatDay(dueDate)}${dueTime ? `, ${dueTime}` : ''}` : 'no date'

function Explanation({ item }: { item: MoodleReportItem }) {
  const { event, status, homework } = item
  if (status === 'moved' && homework) {
    return (
      <>
        Moodle moved it from {dueText(homework)} to {dueText(event)}
        {item.edited ? '. You had set your own date; tick to replace it' : ''}
      </>
    )
  }
  const note =
    status === 'typed' && homework ? (
      <>
        . You already have “<bdi>{homework.title}</bdi>”, due {dueText(homework)}; tick to add this
        too
      </>
    ) : status === 'leftOut' ? (
      '. Deleted or left out before'
    ) : item.past ? (
      '. Already past'
    ) : event.isDeadline ? null : (
      '. May not be homework'
    )
  return (
    <>
      Due {dueText(event)}
      {note}
    </>
  )
}

/** Not in Tollab, and nothing says that it is homework. */
const isDoubtful = ({ event, status }: MoodleReportItem) =>
  !event.isDeadline && (status === 'new' || status === 'leftOut')

const buttonText = ({ added, moved }: MoodleResult) => {
  if (added > 0) return moved > 0 ? `Add ${added} and move ${moved}` : `Add ${added}`
  return moved > 0 ? `Move ${moved}` : 'Done'
}

/** Shows the homework in a Moodle file, and lets the user pick what to add. */
export function MoodlePreview({
  semester,
  calendar,
  onImport,
  onCancel,
}: {
  semester: Semester
  calendar: MoodleCalendar
  onImport: (choices: MoodleChoices) => void
  onCancel: () => void
}) {
  const now = useNow()
  const [choices, setChoices] = useState<Required<MoodleChoices>>({ courses: {}, include: {} })
  // Where a course was recognized, its choice stays out of the way.
  const [correcting, setCorrecting] = useState<readonly string[]>([])
  /** Categories whose events that may not be homework are open. */
  const [shown, setShown] = useState<readonly string[]>([])
  const result = useMemo(
    () =>
      applyMoodle(semester, calendar.events, choices, {
        date: formatYmd(now),
        time: formatClock(now),
      }),
    [semester, calendar, choices, now],
  )

  const { openings, meetings } = calendar
  const leftOut = [
    openings > 0 ? (openings === 1 ? '1 opening time' : `${openings} opening times`) : '',
    meetings > 0 ? `${meetings} repeating meetings` : '',
  ]
    .filter(Boolean)
    .join(' and ')

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()} title="Homework from Moodle" wide>
      <div className="flex flex-col gap-6">
        <p className="text-[15px] text-ink-muted">
          Pick what goes into <bdi>{semester.name}</bdi>. Homework you already have keeps its ticks,
          notes and changes.
        </p>
        {result.groups.map(({ category, courseId, items }) => {
          const same = items.filter((item) => item.status === 'same').length
          const course = semester.courses.find((c) => c.id === courseId)
          const doubtful = items.filter(isDoubtful)
          const showDoubtful = shown.includes(category)
          const row = (item: MoodleReportItem) => (
            <li key={item.event.id}>
              <label
                className={cn(
                  'flex items-start gap-3 py-3',
                  course ? 'cursor-pointer' : 'opacity-60',
                )}
              >
                <Checkbox
                  checked={item.checked}
                  disabled={!course}
                  onCheckedChange={(checked) =>
                    setChoices((c) => ({
                      ...c,
                      include: { ...c.include, [item.event.id]: checked },
                    }))
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium break-words text-ink">
                    <bdi>{item.homework?.title ?? item.event.title}</bdi>
                  </span>
                  <span className="block text-sm text-ink-muted">
                    <Explanation item={item} />
                  </span>
                </span>
              </label>
            </li>
          )
          return (
            <section key={category} aria-label={course?.name ?? (category || 'Other events')}>
              <h3 className="text-lg font-semibold break-words text-ink">
                <bdi>{course?.name ?? (category || 'Other events')}</bdi>
              </h3>
              {course && !correcting.includes(category) && !(category in choices.courses) ? (
                <TextButton
                  className="!min-h-8 text-ink-muted"
                  onClick={() => setCorrecting((c) => [...c, category])}
                >
                  Wrong course?
                </TextButton>
              ) : (
                <Field
                  label={
                    category
                      ? `Course for ${isolate(category)} in Moodle`
                      : 'Course for events without one'
                  }
                >
                  {(id) => (
                    <Select
                      id={id}
                      value={courseId}
                      onChange={(e) =>
                        setChoices((c) => ({
                          ...c,
                          courses: { ...c.courses, [category]: e.target.value },
                        }))
                      }
                    >
                      <option value="">Leave out</option>
                      {semester.courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              )}
              <ul className="mt-1 divide-y divide-line">
                {items.filter((item) => item.status !== 'same' && !isDoubtful(item)).map(row)}
                {doubtful.length > 0 && showDoubtful ? doubtful.map(row) : null}
              </ul>
              {doubtful.length > 0 && !showDoubtful ? (
                <TextButton
                  className="text-ink-muted"
                  onClick={() => setShown((s) => [...s, category])}
                >
                  Show {doubtful.length === 1 ? '1 other event' : `${doubtful.length} other events`}
                </TextButton>
              ) : null}
              {same > 0 ? (
                <p className="mt-2 text-sm text-ink-muted">
                  {same === 1 ? '1 is' : `${same} are`} already in Tollab, with nothing to change.
                </p>
              ) : null}
            </section>
          )
        })}
        {leftOut ? <p className="text-sm text-ink-muted">Not listed: {leftOut}.</p> : null}
        <DialogActions>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onImport(choices)}>
            {buttonText(result)}
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  )
}
