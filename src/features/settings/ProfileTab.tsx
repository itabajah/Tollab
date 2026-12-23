import { profileLabel } from '@/domain/merge'
import { useProfilesState, useSession } from '@/hooks/session'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { usePrompt } from '@/components/ui/ConfirmProvider'
import { useToast } from '@/components/ui/Toast'
import { useSyncState } from '@/hooks/syncContext'
import { CloudStatus } from '@/features/sync/CloudStatus'
import { t } from '@/lib/i18n'
import { BackupSection } from './BackupSection'
import { DeleteProfileSection } from './DeleteProfileSection'
import { SectionTitle } from './SectionTitle'

export function ProfileTab() {
  const session = useSession()
  const profiles = useProfilesState((s) => s.profiles)
  const activeProfileId = useProfilesState((s) => s.activeProfileId)
  const prompt = usePrompt()
  const toast = useToast()
  const hasCloud = useSyncState((s) => s.status !== 'unavailable')

  const active = profiles.find((p) => p.id === activeProfileId)

  const addProfile = async () => {
    const name = await prompt({
      title: t.profile.new,
      label: t.profile.name,
      saveLabel: t.profile.create,
      validate: (v) => (v.trim() ? null : t.profile.nameRequired),
    })
    if (name === null) return
    const result = session.createProfile(name)
    if (result.ok) toast.success(t.profile.created(name.trim()))
    else toast.error(result.error)
  }

  const renameActive = async () => {
    if (!active) return
    const name = await prompt({
      title: t.profile.renameProfile,
      label: t.profile.name,
      initialValue: profileLabel(active.name),
      validate: (v) => (v.trim() ? null : t.profile.nameRequired),
    })
    if (name === null || name.trim() === profileLabel(active.name)) return
    const result = session.renameProfile(active.id, name)
    if (result.ok) toast.success(t.profile.renamed)
    else toast.error(result.error)
  }

  return (
    <div>
      <SectionTitle>{t.profile.title}</SectionTitle>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[min(14rem,100%)] flex-1">
          <Field label={t.profile.active}>
            {(id) => (
              <Select
                id={id}
                value={activeProfileId}
                onChange={(e) => session.switchProfile(e.target.value)}
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {profileLabel(p.name)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Button onClick={() => void renameActive()} aria-label={t.profile.renameProfile}>
          {t.profile.rename}
        </Button>
        <Button onClick={() => void addProfile()} aria-label={t.profile.addProfile}>
          {t.profile.add}
        </Button>
      </div>

      <SectionTitle>{t.profile.cloudSync}</SectionTitle>
      <CloudStatus />
      {hasCloud ? <p className="mt-3 text-xs text-ink-faint">{t.profile.errorReports}</p> : null}

      <SectionTitle>{t.profile.backup}</SectionTitle>
      <BackupSection />

      <DeleteProfileSection />
    </div>
  )
}
