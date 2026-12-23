import { useProfilesState, useSession } from '@/hooks/session'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { usePrompt } from '@/components/ui/ConfirmProvider'
import { useToast } from '@/components/ui/Toast'
import { CloudStatus } from '@/features/sync/CloudStatus'
import { BackupSection } from './BackupSection'
import { DeleteProfileSection } from './DeleteProfileSection'
import { SectionTitle } from './SectionTitle'

export function ProfileTab() {
  const session = useSession()
  const profiles = useProfilesState((s) => s.profiles)
  const activeProfileId = useProfilesState((s) => s.activeProfileId)
  const prompt = usePrompt()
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

  return (
    <div>
      <SectionTitle>Profiles</SectionTitle>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[min(14rem,100%)] flex-1">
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

      <DeleteProfileSection />
    </div>
  )
}
