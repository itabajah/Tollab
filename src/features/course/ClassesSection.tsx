import { useState } from 'react'
import {
  CLASS_TYPES,
  VALIDATION_LIMITS,
  type ClassType,
  type Course,
  type ScheduleSlot,
} from '@/domain/model'
import { classTypeName } from '@/domain/classType'
import { classRoom, createClass } from '@/domain/course'
import { WEEKDAYS } from '@/lib/dates'
import { useAppActions } from '@/hooks/session'
import { useOpenForms } from '@/hooks/useOpenForms'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input, Select } from '@/components/ui/Field'
import { Foldable } from '@/components/ui/Foldable'
import { AddRow, EmptyNote, Rows, Section } from '@/components/ui/Section'
import { t } from '@/lib/i18n'

const byTime = (a: ScheduleSlot, b: ScheduleSlot) => a.day - b.day || a.start.localeCompare(b.start)

export function ClassesSection({ course }: { course: Course }) {
  const { updateCourse } = useAppActions()
  const undoable = useUndoable()
  /** By the id of the class, or 'new'. */
  const forms = useOpenForms()

  const save = (slot: ScheduleSlot) => {
    updateCourse(course.id, (draft) => {
      const index = draft.schedule.findIndex((s) => s.id === slot.id)
      if (index === -1) draft.schedule.push(slot)
      else draft.schedule[index] = slot
    })
  }

  return (
    <Section title={t.course.classes}>
      {course.schedule.length === 0 ? <EmptyNote>{t.course.noClassTimes}</EmptyNote> : null}
      <Rows>
        {[...course.schedule].sort(byTime).map((slot) => {
          const type = classTypeName(slot)
          const time = t.dates.weekdayTime(slot.day, slot.start)
          return (
            <li key={slot.id}>
              <FactRow
                label={
                  <>
                    {time}
                    {type ? (
                      <>
                        {t.common.comma}
                        <bdi>{slot.type === 'other' ? type : type.toLowerCase()}</bdi>
                      </>
                    ) : null}
                  </>
                }
                value={classRoom(course, slot)}
                empty={t.course.addRoom}
                open={forms.isOpen(slot.id)}
                onOpen={() => forms.toggle(slot.id)}
              />
              {forms.has(slot.id) ? (
                <Foldable open={forms.isOpen(slot.id)}>
                  <ClassForm
                    slot={slot}
                    onSave={save}
                    onClose={() => forms.close(slot.id)}
                    onDelete={() =>
                      undoable(t.course.classDeleted, () =>
                        updateCourse(course.id, (draft) => {
                          draft.schedule = draft.schedule.filter((s) => s.id !== slot.id)
                        }),
                      )
                    }
                  />
                </Foldable>
              ) : null}
            </li>
          )
        })}
      </Rows>
      {forms.has('new') ? (
        <ClassForm onSave={save} onClose={() => forms.close('new')} />
      ) : (
        <AddRow onClick={() => forms.open('new')}>{t.course.addClass}</AddRow>
      )}
    </Section>
  )
}

function ClassForm({
  slot,
  onSave,
  onClose,
  onDelete,
}: {
  slot?: ScheduleSlot
  onSave: (slot: ScheduleSlot) => void
  onClose: () => void
  onDelete?: () => void
}) {
  const [type, setType] = useState<ClassType>(slot?.type ?? 'lecture')
  const [title, setTitle] = useState(slot?.title ?? '')
  const [day, setDay] = useState(slot?.day ?? 0)
  const [start, setStart] = useState(slot?.start ?? '')
  const [end, setEnd] = useState(slot?.end ?? '')
  const [room, setRoom] = useState(slot?.room ?? '')
  const [lecturer, setLecturer] = useState(slot?.lecturer ?? '')
  const [error, setError] = useState<string | null>(null)
  // A class that already runs past midnight has to stay editable.
  const overnight = slot !== undefined && slot.end < slot.start

  const save = () => {
    if (!start || !end) return setError(t.course.enterTimes)
    if (end === start || (end < start && !overnight)) {
      return setError(t.common.endBeforeStart)
    }
    onSave(
      createClass({
        ...slot,
        type,
        title: type === 'other' ? title.trim() : '',
        day,
        start,
        end,
        room: room.trim(),
        lecturer: lecturer.trim(),
      }),
    )
    onClose()
  }

  return (
    <form
      className="mb-4 flex flex-col gap-4 rounded-card bg-inset p-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={t.course.type}>
          {(id) => (
            <Select id={id} value={type} onChange={(e) => setType(e.target.value as ClassType)}>
              {CLASS_TYPES.map((value) => (
                <option key={value} value={value}>
                  {t.classTypes[value]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t.course.day}>
          {(id) => (
            <Select id={id} value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {WEEKDAYS.map((value) => (
                <option key={value} value={value}>
                  {t.dates.weekday(value)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t.course.starts}>
          {(id) => (
            <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          )}
        </Field>
        <Field label={t.course.ends}>
          {(id) => (
            <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          )}
        </Field>
      </div>
      {type === 'other' ? (
        <Field label={t.course.whatItIs}>
          {(id) => (
            <Input
              id={id}
              dir="auto"
              value={title}
              maxLength={VALIDATION_LIMITS.COURSE_DETAIL_MAX}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
        </Field>
      ) : null}
      <Field label={t.course.room}>
        {(id) => (
          <Input
            id={id}
            dir="auto"
            value={room}
            maxLength={VALIDATION_LIMITS.COURSE_DETAIL_MAX}
            onChange={(e) => setRoom(e.target.value)}
          />
        )}
      </Field>
      <Field label={t.course.taughtBy}>
        {(id) => (
          <Input
            id={id}
            dir="auto"
            value={lecturer}
            maxLength={VALIDATION_LIMITS.COURSE_DETAIL_MAX}
            onChange={(e) => setLecturer(e.target.value)}
          />
        )}
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-error-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {slot ? t.common.save : t.course.addClass}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t.common.cancel}
        </Button>
        {onDelete ? (
          <Button variant="danger" className="ms-auto" onClick={onDelete}>
            {t.common.delete}
          </Button>
        ) : null}
      </div>
    </form>
  )
}
