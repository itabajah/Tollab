import { useState } from 'react'
import type { Semester } from '@/domain/model'
import { VALIDATION_LIMITS } from '@/domain/model'
import { formatDay } from '@/lib/dates'
import { useAppActions, useAppState } from '@/hooks/session'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { CloseIcon } from '@/components/ui/icons'

/** Name, class dates and days off of one semester. */
export function SemesterDialog({
  semester,
  open,
  onOpenChange,
}: {
  semester: Semester
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Edit semester">
      <SemesterForm semester={semester} onDone={() => onOpenChange(false)} />
    </Dialog>
  )
}

function SemesterForm({ semester, onDone }: { semester: Semester; onDone: () => void }) {
  const others = useAppState((s) => s.data.semesters).filter((s) => s.id !== semester.id)
  const { renameSemester, updateSemesterDates, deleteSemester } = useAppActions()
  const undoable = useUndoable()
  const [name, setName] = useState(semester.name)
  const [startDate, setStartDate] = useState(semester.startDate)
  const [endDate, setEndDate] = useState(semester.endDate)
  const [daysOff, setDaysOff] = useState(semester.daysOff)
  const [newDayOff, setNewDayOff] = useState('')
  const [tried, setTried] = useState(false)

  const trimmed = name.trim()
  const nameError = !trimmed
    ? 'Enter a name'
    : others.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())
      ? 'Another semester has this name'
      : null
  const dateError =
    startDate && endDate && endDate < startDate ? 'This is before the first day' : null

  const save = () => {
    setTried(true)
    if (nameError || dateError) return
    // A date that was picked but not added is meant to be saved too.
    const days = newDayOff ? [...daysOff, newDayOff] : daysOff
    undoable('Semester saved', () => {
      renameSemester(semester.id, trimmed)
      updateSemesterDates(semester.id, { startDate, endDate, daysOff: days })
    })
    onDone()
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <Field label="Name" error={tried ? nameError : null}>
        {(id) => (
          <Input
            id={id}
            dir="auto"
            value={name}
            maxLength={VALIDATION_LIMITS.SEMESTER_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First day of classes">
          {(id) => (
            <Input
              id={id}
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          )}
        </Field>
        <Field label="Last day of classes" error={dateError}>
          {(id) => (
            <Input
              id={id}
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label="Days without classes" hint="Holidays and other days off">
        {(id) => (
          <div className="flex gap-2">
            <Input
              id={id}
              type="date"
              value={newDayOff}
              onChange={(e) => setNewDayOff(e.target.value)}
            />
            <Button
              disabled={!newDayOff}
              onClick={() => {
                setDaysOff([...new Set([...daysOff, newDayOff])].sort())
                setNewDayOff('')
              }}
            >
              Add day
            </Button>
          </div>
        )}
      </Field>
      {daysOff.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {daysOff.map((day) => (
            <li
              key={day}
              className="flex items-center gap-1 rounded-control bg-inset ps-3 text-sm text-ink"
            >
              {formatDay(day)}
              <button
                type="button"
                aria-label={`Remove ${formatDay(day)}`}
                className="flex size-9 items-center justify-center rounded-control text-ink-muted hover:text-ink"
                onClick={() => setDaysOff(daysOff.filter((d) => d !== day))}
              >
                <CloseIcon width={14} height={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <DialogActions>
        <Button
          variant="danger"
          className="me-auto"
          onClick={() => {
            undoable(`Deleted ${semester.name}`, () => deleteSemester(semester.id))
            onDone()
          }}
        >
          Delete semester
        </Button>
        <Button type="submit" variant="primary">
          Save
        </Button>
      </DialogActions>
    </form>
  )
}
