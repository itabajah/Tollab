import { useMemo, useState } from 'react'
import { useAppActions, useAppState } from '@/hooks/session'
import { useNow } from '@/hooks/useNow'
import { generateSemesterOptions } from '@/domain/semester'
import { currentSemesterOption } from '@/domain/semesterPhase'
import { VALIDATION_LIMITS } from '@/domain/model'
import { Select, Field, Input } from '@/components/ui/Field'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { useToast } from '@/components/ui/Toast'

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
      setError('Semester name is required')
      return
    }
    if (name.length > VALIDATION_LIMITS.SEMESTER_NAME_MAX) {
      setError('Semester name is too long')
      return
    }
    if (semesters.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      setError('A semester with this name already exists')
      return
    }
    addSemester(name)
    toast.success(`Added ${name}`)
    setError(null)
    setCustomName('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Add a semester">
      <div className="flex flex-col gap-4">
        <Field label="Semester name" error={error}>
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
                  {name}
                </option>
              ))}
              <option value="custom">Custom…</option>
            </Select>
          )}
        </Field>
        {choice === 'custom' ? (
          <Field label="Custom name">
            {(id) => (
              <Input
                id={id}
                value={customName}
                placeholder="e.g. Exchange Semester"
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
            Cancel
          </Button>
          <Button variant="primary" onClick={create}>
            Add semester
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  )
}
