import { useProfilesState, useSession } from '@/hooks/session'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { useConfirm, usePrompt } from '@/components/ui/ConfirmProvider'
import { useToast } from '@/components/ui/Toast'
import { CloudStatus } from '@/features/sync/CloudStatus'
import { BackupSection } from './BackupSection'
import { SectionTitle } from './SectionTitle'

export function ProfileTab() {
  const session = useSession()
  const profiles = useProfilesState((s) => s.profiles)
  const activeProfileId = useProfilesState((s) => s.activeProfileId)
  const prompt = usePrompt()
  const confirm = useConfirm()
  const toast = useToast()

  const active = profiles.find((p) => p.id === activeProfileId)

  const addProfile = async () => {
    const name = await prompt({
      title: 'New profile',
      label: 'Profile name',
      saveLabel: 'Create',
      validate: (v) => (v.trim() ? null : 'Profile name is required'),
    })
    if (name === null) return
    const result = session.createProfile(name)
    if (result.ok) toast.success(`Created profile ${name.trim()}`)
    else toast.error(result.error)
  }

  const renameActive = async () => {
    if (!active) return
    const name = await prompt({
      title: 'Rename profile',
      label: 'Profile name',
      initialValue: active.name,
      validate: (v) => (v.trim() ? null : 'Profile name is required'),
    })
    if (name === null) return
    const result = session.renameProfile(active.id, name)
    if (result.ok) toast.success('Profile renamed')
    else toast.error(result.error)
  }

  const deleteActive = async () => {
    if (!active) return
    const ok = await confirm({
      title: 'Delete profile?',
      message: `Delete "${active.name}" and all of its data? This cannot be undone.`,
      confirmLabel: 'Delete',
      dangerous: true,
    })
    if (!ok) return
    session.deleteProfile(active.id)
    toast.success('Profile deleted')
  }

  return (
    <div>
      <SectionTitle>Profiles</SectionTitle>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="Active profile">
            {(id) => (
              <Select
                id={id}
                value={activeProfileId}
                onChange={(e) => session.switchProfile(e.target.value)}
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Button onClick={() => void renameActive()} aria-label="Rename profile">
          Rename
        </Button>
        <Button onClick={() => void addProfile()} aria-label="Add profile">
          Add
        </Button>
      </div>

      <SectionTitle>Cloud sync</SectionTitle>
      <CloudStatus />

      <SectionTitle>Backup</SectionTitle>
      <BackupSection />

      <div className="mt-4 border-t border-line pt-4">
        <Button variant="danger" onClick={() => void deleteActive()} aria-label="Delete profile">
          Delete profile
        </Button>
      </div>
    </div>
  )
}
