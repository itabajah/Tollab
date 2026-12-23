import { useRef, useState } from 'react'
import type { Course } from '@/domain/model'
import type { Moed } from '@/domain/ids'
import { formatDay } from '@/lib/dates'
import { useAppActions } from '@/hooks/session'
import { useHighlight } from '@/hooks/useHighlight'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input } from '@/components/ui/Field'
import { AddRow, EmptyNote, Rows, Section } from '@/components/ui/Section'

const KEYS = {
  A: { date: 'moedA', start: 'moedAStart', end: 'moedAEnd' },
  B: { date: 'moedB', start: 'moedBStart', end: 'moedBEnd' },
} as const

export function ExamsSection({ course, focus }: { course: Course; focus: Moed | undefined }) {
  const [editing, setEditing] = useState<Moed | null>(null)
  const dated = (['A', 'B'] as const).filter((moed) => course.exams[KEYS[moed].date])
  const missing = (['A', 'B'] as const).find((moed) => !course.exams[KEYS[moed].date])

  return (
    <Section title="Exams">
      {dated.length === 0 ? <EmptyNote>No exam dates yet.</EmptyNote> : null}
      <Rows>
        {dated.map((moed) => (
          <ExamRow
            key={moed}
            course={course}
            moed={moed}
            highlight={focus === moed}
            open={editing === moed}
            onOpenChange={(open) => setEditing(open ? moed : null)}
          />
        ))}
      </Rows>
      {missing && editing !== missing ? (
        <AddRow onClick={() => setEditing(missing)}>Add exam</AddRow>
      ) : null}
      {missing && editing === missing ? (
        <ExamForm course={course} moed={missing} onClose={() => setEditing(null)} />
      ) : null}
    </Section>
  )
}

function ExamRow({
  course,
  moed,
  highlight,
  open,
  onOpenChange,
}: {
  course: Course
  moed: Moed
  highlight: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const ref = useRef<HTMLLIElement>(null)
  useHighlight(ref, highlight)
  const keys = KEYS[moed]
  const [date, start, end] = [
    course.exams[keys.date],
    course.exams[keys.start],
    course.exams[keys.end],
  ]
  const time = start ? `, ${start}${end ? ` to ${end}` : ''}` : ''
  return (
    <li ref={ref}>
      <FactRow
        label={`Moed ${moed}`}
        value={`${formatDay(date)}${time}`}
        open={open}
        onOpen={() => onOpenChange(!open)}
      />
      {open ? <ExamForm course={course} moed={moed} onClose={() => onOpenChange(false)} /> : null}
    </li>
  )
}

function ExamForm({ course, moed, onClose }: { course: Course; moed: Moed; onClose: () => void }) {
  const { updateCourse } = useAppActions()
  const undoable = useUndoable()
  const keys = KEYS[moed]
  const exists = course.exams[keys.date] !== ''
  const [date, setDate] = useState(course.exams[keys.date])
  const [start, setStart] = useState(course.exams[keys.start])
  const [end, setEnd] = useState(course.exams[keys.end])
  const [error, setError] = useState<string | null>(null)

  const store = (values: { date: string; start: string; end: string }) =>
    updateCourse(course.id, (draft) => {
      draft.exams[keys.date] = values.date
      draft.exams[keys.start] = values.start
      draft.exams[keys.end] = values.end
    })

  return (
    <form
      className="mb-4 flex flex-col gap-4 rounded-card bg-inset p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!date) return setError('Pick a date')
        if (start && end && end <= start) return setError('The end has to be after the start')
        store({ date, start, end })
        onClose()
      }}
    >
      <Field label={`Moed ${moed} date`}>
        {(id) => (
          <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Starts, optional">
          {(id) => (
            <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          )}
        </Field>
        <Field label="Ends, optional">
          {(id) => (
            <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          )}
        </Field>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-error-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {exists ? 'Save' : 'Add exam'}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {exists ? (
          <Button
            variant="danger"
            className="ms-auto"
            onClick={() => {
              undoable(`Moed ${moed} deleted`, () => store({ date: '', start: '', end: '' }))
              onClose()
            }}
          >
            Delete
          </Button>
        ) : null}
      </div>
    </form>
  )
}
