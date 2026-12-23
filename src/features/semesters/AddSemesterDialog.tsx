import { useMemo, useState } from 'react'
import { useAppActions, useAppState } from '@/hooks/session'
import { useNow } from '@/hooks/useNow'
import { generateSemesterOptions, isSemesterCalled, semesterLabel } from '@/domain/semester'
import { currentSemesterOption } from '@/domain/semesterPhase'
import { VALIDATION_LIMITS } from '@/domain/model'
import { Select, Field, Input } from '@/components/ui/Field'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { useToast } from '@/components/ui/Toast'
import { t } from '@/lib/i18n'

export function AddSemesterDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const semesters = useAppState((s) => s.data.semesters)
  const { addSemester } = useAppActions()
  const toast = useToast()
  const now = useNow()
  const options = useMemo(() => generateSemesterOptions(now), [now])
  const [choice, setChoice] = useState(currentSemesterOption(now) ?? options[0] ?? 'custom')
  const [customName, setCustomName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const create = () => {
    const name = (choice === 'custom' ? customName : choice).trim()
    if (name.length === 0) {
      setError(t.semesters.nameRequired)
      return
    }
    if (name.length > VALIDATION_LIMITS.SEMESTER_NAME_MAX) {
      setError(t.semesters.nameTooLong)
      return
    }
    if (semesters.some((s) => isSemesterCalled(s, name))) {
      setError(t.semesters.nameExists)
      return
    }
    addSemester(name)
    toast.success(t.semesters.added(semesterLabel(name)))
    setError(null)
    setCustomName('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t.semesters.addASemester}>
      <div className="flex flex-col gap-4">
        <Field label={t.semesters.name} error={error}>
          {(id) => (
            <Select
              id={id}
              value={choice}
              onChange={(e) => {
                setChoice(e.target.value)
                setError(null)
              }}
            >
              {options.map((name) => (
                <option key={name} value={name}>
                  {semesterLabel(name)}
                </option>
              ))}
              <option value="custom">{t.semesters.custom}</option>
            </Select>
          )}
        </Field>
        {choice === 'custom' ? (
          <Field label={t.semesters.customName}>
            {(id) => (
              <Input
                id={id}
                dir="auto"
                value={customName}
                placeholder={t.semesters.customExample}
                onChange={(e) => {
                  setCustomName(e.target.value)
                  setError(null)
                }}
              />
            )}
          </Field>
        ) : null}
        <DialogActions>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button variant="primary" onClick={create}>
            {t.semesters.add}
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  )
}
