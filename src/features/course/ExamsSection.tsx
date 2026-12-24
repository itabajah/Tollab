import { useRef, useState, type ReactNode } from 'react'
import { VALIDATION_LIMITS, type Course, type Midterm } from '@/domain/model'
import { newId, type Moed } from '@/domain/ids'
import { formatDay } from '@/lib/dates'
import { t } from '@/lib/i18n'
import type { CourseFocus } from '@/lib/route'
import { useAppActions } from '@/hooks/session'
import { useHighlight } from '@/hooks/useHighlight'
import { useOpenForms } from '@/hooks/useOpenForms'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input, Select } from '@/components/ui/Field'
import { Foldable } from '@/components/ui/Foldable'
import { AddRow, EmptyNote, Rows, Section } from '@/components/ui/Section'

const KEYS = {
  A: { date: 'moedA', start: 'moedAStart', end: 'moedAEnd' },
  B: { date: 'moedB', start: 'moedBStart', end: 'moedBEnd' },
} as const

const NEW_MIDTERM = 'new midterm'
const midtermName = ({ moed }: Pick<Midterm, 'moed'>) =>
  moed === 'A' ? t.exam.midterm : t.exam.midtermMoed(moed)

interface Sitting {
  date: string
  start: string
  end: string
}

export function ExamsSection({
  course,
  focus,
}: {
  course: Course
  focus: Extract<CourseFocus, { kind: 'exam' | 'homework' | 'midterm' }> | undefined
}) {
  /** By moed, by the id of a midterm, or NEW_MIDTERM. */
  const forms = useOpenForms()
  const dated = (['A', 'B'] as const).filter((moed) => course.exams[KEYS[moed].date])
  const missing = (['A', 'B'] as const).find((moed) => !course.exams[KEYS[moed].date])
  const midterms = [...course.midterms].sort((a, b) => a.date.localeCompare(b.date))

  return (
    <Section title={t.course.exams}>
      {dated.length + midterms.length === 0 ? <EmptyNote>{t.course.noExams}</EmptyNote> : null}
      <Rows>
        {midterms.map((midterm) => (
          <ExamRow
            key={midterm.id}
            label={midtermName(midterm)}
            sitting={midterm}
            note={midterm.note}
            highlight={focus?.kind === 'midterm' && focus.id === midterm.id}
            id={midterm.id}
            forms={forms}
          >
            <MidtermForm
              course={course}
              midterm={midterm}
              onClose={() => forms.close(midterm.id)}
            />
          </ExamRow>
        ))}
        {dated.map((moed) => (
          <ExamRow
            key={moed}
            label={t.exam.moed(moed)}
            sitting={finalSitting(course, moed)}
            highlight={focus?.kind === 'exam' && focus.moed === moed}
            id={moed}
            forms={forms}
          >
            <FinalForm course={course} moed={moed} onClose={() => forms.close(moed)} />
          </ExamRow>
        ))}
      </Rows>
      {missing && forms.has(missing) ? (
        <FinalForm
          key={missing}
          course={course}
          moed={missing}
          onClose={() => forms.close(missing)}
        />
      ) : missing ? (
        <AddRow onClick={() => forms.open(missing)}>{t.course.addExam}</AddRow>
      ) : null}
      {forms.has(NEW_MIDTERM) ? (
        <MidtermForm course={course} onClose={() => forms.close(NEW_MIDTERM)} />
      ) : (
        <AddRow onClick={() => forms.open(NEW_MIDTERM)}>{t.course.addMidterm}</AddRow>
      )}
    </Section>
  )
}

const finalSitting = ({ exams }: Course, moed: Moed): Sitting => ({
  date: exams[KEYS[moed].date],
  start: exams[KEYS[moed].start],
  end: exams[KEYS[moed].end],
})

function ExamRow({
  label,
  sitting: { date, start, end },
  note,
  highlight,
  id,
  forms,
  children,
}: {
  label: string
  sitting: Sitting
  note?: string
  highlight: boolean
  id: string
  forms: ReturnType<typeof useOpenForms>
  /** The form that shows while it is open. */
  children: ReactNode
}) {
  const ref = useRef<HTMLLIElement>(null)
  useHighlight(ref, highlight)
  const time = start && end ? t.dates.range(start, end) : start
  return (
    <li ref={ref}>
      <FactRow
        label={label}
        value={date ? [formatDay(date), time].filter(Boolean).join(t.common.comma) : ''}
        empty={t.course.addDate}
        open={forms.isOpen(id)}
        onOpen={() => forms.toggle(id)}
      />
      {note ? (
        <p className="-mt-1 pb-2 text-sm text-ink-muted">
          <bdi>{note}</bdi>
        </p>
      ) : null}
      {forms.has(id) ? <Foldable open={forms.isOpen(id)}>{children}</Foldable> : null}
    </li>
  )
}

function FinalForm({ course, moed, onClose }: { course: Course; moed: Moed; onClose: () => void }) {
  const { updateCourse } = useAppActions()
  const undoable = useUndoable()
  const keys = KEYS[moed]
  const store = (values: Sitting) =>
    updateCourse(course.id, (draft) => {
      draft.exams[keys.date] = values.date
      draft.exams[keys.start] = values.start
      draft.exams[keys.end] = values.end
    })

  return (
    <SittingForm
      dateLabel={t.course.moedDate(moed)}
      addLabel={t.course.addExam}
      sitting={finalSitting(course, moed)}
      exists={course.exams[keys.date] !== ''}
      onSave={store}
      onDelete={() =>
        undoable(t.course.moedDeleted(moed), () => store({ date: '', start: '', end: '' }))
      }
      onClose={onClose}
    />
  )
}

function MidtermForm({
  course,
  midterm,
  onClose,
}: {
  course: Course
  midterm?: Midterm
  onClose: () => void
}) {
  const { updateCourse } = useAppActions()
  const undoable = useUndoable()
  const [moed, setMoed] = useState<Midterm['moed']>(midterm?.moed ?? 'A')
  const [note, setNote] = useState(midterm?.note ?? '')

  return (
    <SittingForm
      dateLabel={t.course.midtermDate}
      addLabel={t.course.addMidterm}
      sitting={midterm ?? { date: '', start: '', end: '' }}
      exists={midterm !== undefined}
      onSave={({ date, start, end }) => {
        const saved = { id: midterm?.id ?? newId(), moed, date, start, end, note: note.trim() }
        updateCourse(course.id, (draft) => {
          const index = draft.midterms.findIndex((m) => m.id === saved.id)
          if (index === -1) draft.midterms.push(saved)
          else draft.midterms[index] = saved
        })
      }}
      onDelete={() =>
        undoable(t.course.midtermDeleted, () =>
          updateCourse(course.id, (draft) => {
            draft.midterms = draft.midterms.filter((m) => m.id !== midterm?.id)
          }),
        )
      }
      onClose={onClose}
    >
      <Field label={t.course.moed}>
        {(id) => (
          <Select id={id} value={moed} onChange={(e) => setMoed(e.target.value as Midterm['moed'])}>
            {(['A', 'B', 'C'] as const).map((value) => (
              <option key={value} value={value}>
                {t.exam.moed(value)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t.course.noteOptional}>
        {(id) => (
          <Input
            id={id}
            dir="auto"
            value={note}
            maxLength={VALIDATION_LIMITS.COURSE_DETAIL_MAX}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
      </Field>
    </SittingForm>
  )
}

/** Date and hours of one exam, with whatever `children` add. */
function SittingForm({
  dateLabel,
  addLabel,
  sitting,
  exists,
  onSave,
  onDelete,
  onClose,
  children,
}: {
  dateLabel: string
  addLabel: string
  sitting: Sitting
  exists: boolean
  onSave: (sitting: Sitting) => void
  onDelete: () => void
  onClose: () => void
  children?: ReactNode
}) {
  const [date, setDate] = useState(sitting.date)
  const [start, setStart] = useState(sitting.start)
  const [end, setEnd] = useState(sitting.end)
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      className="mb-4 flex flex-col gap-4 rounded-card bg-inset p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!date) return setError(t.course.pickDate)
        if (start && end && end <= start) return setError(t.common.endBeforeStart)
        onSave({ date, start, end })
        onClose()
      }}
    >
      <Field label={dateLabel}>
        {(id) => <DateInput id={id} value={date} onChange={setDate} />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t.course.startsOptional}>
          {(id) => (
            <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          )}
        </Field>
        <Field label={t.course.endsOptional}>
          {(id) => (
            <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          )}
        </Field>
      </div>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-error-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {exists ? t.common.save : addLabel}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t.common.cancel}
        </Button>
        {exists ? (
          <Button
            variant="danger"
            className="ms-auto"
            onClick={() => {
              onDelete()
              onClose()
            }}
          >
            {t.common.delete}
          </Button>
        ) : null}
      </div>
    </form>
  )
}
