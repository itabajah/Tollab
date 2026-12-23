import { useMemo, useState } from 'react'
import type { Homework, Semester } from '@/domain/model'
import { semesterLabel } from '@/domain/semester'
import { formatClock, formatDay, formatYmd } from '@/lib/dates'
import { isolate } from '@/lib/bidi'
import { cn } from '@/lib/cn'
import { useNow } from '@/hooks/useNow'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { Field, Select } from '@/components/ui/Field'
import { TextButton } from '@/components/ui/Section'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import {
  applyMoodle,
  type MoodleChoices,
  type MoodleReportItem,
  type MoodleResult,
} from '@/services/importers/applyMoodle'
import type { MoodleCalendar } from '@/services/importers/moodle'

const dueText = ({ dueDate, dueTime }: Pick<Homework, 'dueDate' | 'dueTime'>) =>
  dueDate ? [formatDay(dueDate), dueTime].filter(Boolean).join(t.common.comma) : t.moodle.noDate

function Explanation({ item }: { item: MoodleReportItem }) {
  const { event, status, homework } = item
  const due = dueText(event)
  if (status === 'moved' && homework) {
    const before = dueText(homework)
    return item.edited ? t.moodle.movedOwn(before, due) : t.moodle.movedFrom(before, due)
  }
  if (status === 'typed' && homework) {
    return fill(t.moodle.dueTyped(due, dueText(homework)), { title: <bdi>{homework.title}</bdi> })
  }
  if (status === 'leftOut') return t.moodle.dueLeftOut(due)
  if (item.past) return t.moodle.duePast(due)
  return event.isDeadline ? t.moodle.due(due) : t.moodle.dueDoubtful(due)
}

/** Not in Tollab, and nothing says that it is homework. */
const isDoubtful = ({ event, status }: MoodleReportItem) =>
  !event.isDeadline && (status === 'new' || status === 'leftOut')

const buttonText = ({ added, moved }: MoodleResult) => {
  if (added > 0) return moved > 0 ? t.moodle.addAndMove(added, moved) : t.moodle.addN(added)
  return moved > 0 ? t.moodle.moveN(moved) : t.common.done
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
  const leftOut =
    openings > 0 && meetings > 0
      ? t.moodle.and(t.moodle.openings(openings), t.moodle.meetings(meetings))
      : openings > 0
        ? t.moodle.openings(openings)
        : meetings > 0
          ? t.moodle.meetings(meetings)
          : ''

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()} title={t.moodle.title} wide>
      <div className="flex flex-col gap-6">
        <p className="text-body text-ink-muted">
          {fill(t.moodle.pick, { semester: <bdi>{semesterLabel(semester.name)}</bdi> })}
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
            <section key={category} aria-label={course?.name ?? (category || t.moodle.otherEvents)}>
              <h3 className="text-lg font-semibold break-words text-ink">
                <bdi>{course?.name ?? (category || t.moodle.otherEvents)}</bdi>
              </h3>
              {course && !correcting.includes(category) && !(category in choices.courses) ? (
                <TextButton
                  className="!min-h-8 text-ink-muted"
                  onClick={() => setCorrecting((c) => [...c, category])}
                >
                  {t.moodle.wrongCourse}
                </TextButton>
              ) : (
                <Field
                  label={category ? t.moodle.courseFor(isolate(category)) : t.moodle.courseForRest}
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
                      <option value="">{t.moodle.leaveOut}</option>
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
                  {t.moodle.showOther(doubtful.length)}
                </TextButton>
              ) : null}
              {same > 0 ? (
                <p className="mt-2 text-sm text-ink-muted">{t.moodle.same(same)}</p>
              ) : null}
            </section>
          )
        })}
        {leftOut ? <p className="text-sm text-ink-muted">{t.moodle.notListed(leftOut)}</p> : null}
        <DialogActions>
          <Button variant="ghost" onClick={onCancel}>
            {t.common.cancel}
          </Button>
          <Button variant="primary" onClick={() => onImport(choices)}>
            {buttonText(result)}
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  )
}
