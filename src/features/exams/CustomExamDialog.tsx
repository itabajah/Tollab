import { useState } from 'react'
import type { CustomExam } from '@/domain/model'
import { validateCustomExam, type CustomExamErrors } from '@/domain/examMode'
import { courseColorFromHue, hueFromColor } from '@/domain/colors'
import { courseColors } from '@/lib/courseColor'
import { useToast } from '@/components/ui/Toast'
import { useUndoable } from '@/hooks/useUndoable'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { t } from '@/lib/i18n'
import { useExamActions } from './useExamActions'

const DEFAULT_HUE = 210

export function CustomExamDialog({
  open,
  onOpenChange,
  semesterId,
  exam,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  semesterId: string
  exam?: CustomExam | null
}) {
  const { addCustomExam, updateCustomExam, removeCustomExam } = useExamActions()
  const toast = useToast()
  const undoable = useUndoable()

  const [name, setName] = useState('')
  const [label, setLabel] = useState('')
  const [date, setDate] = useState('')
  const [hue, setHue] = useState(DEFAULT_HUE)
  const [errors, setErrors] = useState<CustomExamErrors>({})

  // Seed the form whenever the dialog opens (for a new or existing exam).
  const [seededFor, setSeededFor] = useState<CustomExam | null | undefined>(undefined)
  const target = open ? (exam ?? null) : undefined
  if (target !== seededFor) {
    setSeededFor(target)
    if (target !== undefined) {
      setName(target?.name ?? '')
      setLabel(target?.label ?? '')
      setDate(target?.date ?? '')
      setHue(target?.color ? hueFromColor(target.color) : DEFAULT_HUE)
      setErrors({})
    }
  }

  const save = () => {
    const result = validateCustomExam({ name, label, date })
    if (!result.valid) {
      setErrors(result.errors)
      return
    }
    if (exam) {
      updateCustomExam(semesterId, exam.id, { name, label, date, hue })
      toast.success(t.exams.updated)
    } else {
      addCustomExam(semesterId, { name, label, date, hue })
      toast.success(t.exams.added)
    }
    onOpenChange(false)
  }

  const onDelete = () => {
    if (!exam) return
    undoable(t.common.deleted(exam.name), () => removeCustomExam(semesterId, exam.id))
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={exam ? t.exams.edit : t.exams.add}>
      <div className="flex flex-col gap-4">
        <Field label={t.common.name} error={errors.name ?? null}>
          {(id) => (
            <Input
              id={id}
              dir="auto"
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Field label={t.exams.label} hint={t.exams.labelHint} error={errors.label ?? null}>
          {(id) => (
            <Input id={id} dir="auto" value={label} onChange={(e) => setLabel(e.target.value)} />
          )}
        </Field>
        <Field label={t.common.date} error={errors.date ?? null}>
          {(id) => (
            <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          )}
        </Field>
        <Field label={t.common.color}>
          {(id) => (
            <div className="flex items-center gap-3">
              <input
                id={id}
                type="range"
                min={0}
                max={360}
                value={hue}
                onChange={(e) => setHue(Number(e.target.value))}
                className="hue-slider flex-1"
              />
              <span
                aria-hidden="true"
                {...courseColors(courseColorFromHue(hue))}
                className="course-colors size-6 shrink-0 rounded-full bg-course"
              />
            </div>
          )}
        </Field>

        <DialogActions>
          {exam ? (
            <Button variant="danger" className="me-auto" onClick={onDelete}>
              {t.common.delete}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button variant="primary" onClick={save}>
            {t.common.save}
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  )
}
