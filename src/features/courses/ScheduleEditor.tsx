import { useState } from 'react'
import { CLASS_TYPES, VALIDATION_LIMITS, type ClassType, type ScheduleSlot } from '@/domain/model'
import { createClass } from '@/domain/course'
import { classLabel, DAY_LABELS, formatClassTime, TYPE_LABELS } from './classLabels'
import { Field, Input, Select } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { CloseIcon, PlusIcon } from '@/components/ui/icons'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/** What the class is, then where, each in its own text direction. */
const classDetails = (slot: ScheduleSlot) => [classLabel(slot), slot.room].filter(Boolean)

export function ScheduleEditor({
  slots,
  onChange,
}: {
  slots: ScheduleSlot[]
  onChange: (slots: ScheduleSlot[]) => void
}) {
  const [day, setDay] = useState(0)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [type, setType] = useState<ClassType>('lecture')
  const [room, setRoom] = useState('')
  const [error, setError] = useState<string | null>(null)

  const addSlot = () => {
    if (!HHMM.test(start) || !HHMM.test(end)) {
      setError('Enter valid times (HH:MM)')
      return
    }
    if (end <= start) {
      setError('End time must be after the start time')
      return
    }
    onChange([...slots, createClass({ day, start, end, type, room: room.trim() })])
    setStart('')
    setEnd('')
    setRoom('')
    setError(null)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {slots.length === 0 ? (
          <p className="text-xs text-ink-faint">No class times yet.</p>
        ) : (
          slots.map((slot) => (
            <span
              key={slot.id}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-inset py-1 pr-1 pl-2.5 text-xs text-ink"
            >
              {formatClassTime(slot)}
              {classDetails(slot).map((text, i) => (
                <span key={i} className="text-ink-muted">
                  · <bdi>{text}</bdi>
                </span>
              ))}
              <button
                type="button"
                aria-label={`Remove ${formatClassTime(slot)}`}
                className="inline-flex size-4 items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-error-bg hover:text-error-border focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
                onClick={() => onChange(slots.filter((s) => s.id !== slot.id))}
              >
                <CloseIcon width={10} height={10} strokeWidth={3} />
              </button>
            </span>
          ))
        )}
      </div>

      {/* Time inputs don't shrink much, so on a phone type and day get rows of their own. */}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:flex sm:flex-wrap">
        <div className="col-span-full">
          <Field label="Type">
            {(id) => (
              <Select id={id} value={type} onChange={(e) => setType(e.target.value as ClassType)}>
                {CLASS_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {TYPE_LABELS[value]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <div className="col-span-full">
          <Field label="Day">
            {(id) => (
              <Select id={id} value={day} onChange={(e) => setDay(Number(e.target.value))}>
                {DAY_LABELS.map((label, value) => (
                  <option key={label} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="From">
          {(id) => (
            <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          )}
        </Field>
        <Field label="To">
          {(id) => (
            <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          )}
        </Field>
        <div className="col-span-2">
          <Field label="Room">
            {(id) => (
              <Input
                id={id}
                dir="auto"
                className="sm:w-32"
                value={room}
                maxLength={VALIDATION_LIMITS.COURSE_DETAIL_MAX}
                onChange={(e) => setRoom(e.target.value)}
              />
            )}
          </Field>
        </div>
        <IconButton aria-label="Add slot" onClick={addSlot}>
          <PlusIcon />
        </IconButton>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-error-text">
          {error}
        </p>
      ) : null}
    </div>
  )
}
