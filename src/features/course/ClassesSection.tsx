import { useState } from 'react'
import {
  CLASS_TYPES,
  VALIDATION_LIMITS,
  type ClassType,
  type Course,
  type ScheduleSlot,
} from '@/domain/model'
import { CLASS_TYPE_NAMES, classTypeName } from '@/domain/classType'
import { classRoom, createClass } from '@/domain/course'
import { WEEKDAY_NAMES } from '@/lib/dates'
import { useAppActions } from '@/hooks/session'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input, Select } from '@/components/ui/Field'
import { AddRow, EmptyNote, Rows, Section } from '@/components/ui/Section'

const byTime = (a: ScheduleSlot, b: ScheduleSlot) => a.day - b.day || a.start.localeCompare(b.start)

export function ClassesSection({ course }: { course: Course }) {
  const { updateCourse } = useAppActions()
  const undoable = useUndoable()
  /** The id of the class being edited, or 'new'. */
  const [editing, setEditing] = useState<string | null>(null)

  const save = (slot: ScheduleSlot) => {
    updateCourse(course.id, (draft) => {
      const index = draft.schedule.findIndex((s) => s.id === slot.id)
      if (index === -1) draft.schedule.push(slot)
      else draft.schedule[index] = slot
    })
    setEditing(null)
  }

  return (
    <Section title="Classes">
      {course.schedule.length === 0 ? <EmptyNote>No class times yet.</EmptyNote> : null}
      <Rows>
        {[...course.schedule].sort(byTime).map((slot) => {
          const type = classTypeName(slot)
          const time = `${WEEKDAY_NAMES[slot.day]!.slice(0, 3)} ${slot.start}`
          return (
            <li key={slot.id}>
              <FactRow
                label={
                  <>
                    {time}
                    {type ? (
                      <>
                        , <bdi>{slot.type === 'other' ? type : type.toLowerCase()}</bdi>
                      </>
                    ) : null}
                  </>
                }
                value={classRoom(course, slot)}
                empty="Add room"
                open={editing === slot.id}
                onOpen={() => setEditing(editing === slot.id ? null : slot.id)}
              />
              {editing === slot.id ? (
                <ClassForm
                  slot={slot}
                  onSave={save}
                  onClose={() => setEditing(null)}
                  onDelete={() =>
                    undoable('Class deleted', () =>
                      updateCourse(course.id, (draft) => {
                        draft.schedule = draft.schedule.filter((s) => s.id !== slot.id)
                      }),
                    )
                  }
                />
              ) : null}
            </li>
          )
        })}
      </Rows>
      {editing === 'new' ? (
        <ClassForm onSave={save} onClose={() => setEditing(null)} />
      ) : (
        <AddRow onClick={() => setEditing('new')}>Add class</AddRow>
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
    if (!start || !end) return setError('Enter when it starts and ends')
    if (end === start || (end < start && !overnight)) {
      return setError('The end has to be after the start')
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
        <Field label="Type">
          {(id) => (
            <Select id={id} value={type} onChange={(e) => setType(e.target.value as ClassType)}>
              {CLASS_TYPES.map((value) => (
                <option key={value} value={value}>
                  {CLASS_TYPE_NAMES[value]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Day">
          {(id) => (
            <Select id={id} value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {WEEKDAY_NAMES.map((name, value) => (
                <option key={name} value={value}>
                  {name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Starts">
          {(id) => (
            <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          )}
        </Field>
        <Field label="Ends">
          {(id) => (
            <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          )}
        </Field>
      </div>
      {type === 'other' ? (
        <Field label="What it is">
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
      <Field label="Room">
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
      <Field label="Taught by">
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
          {slot ? 'Save' : 'Add class'}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {onDelete ? (
          <Button variant="danger" className="ms-auto" onClick={onDelete}>
            Delete
          </Button>
        ) : null}
      </div>
    </form>
  )
}
