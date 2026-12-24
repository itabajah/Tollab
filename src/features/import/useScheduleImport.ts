import { useState } from 'react'
import { profileLabel } from '@/domain/merge'
import { useProfilesState, useSession } from '@/hooks/session'
import { navigate } from '@/hooks/useRoute'
import { useToast } from '@/components/ui/Toast'
import { semesterLabel, sortSemesters } from '@/domain/semester'
import { isolate } from '@/lib/bidi'
import { t } from '@/lib/i18n'
import { applyImports, type SemesterReport } from '@/services/importers/applyImport'
import type { ImportedRange, RangeProgress } from '@/services/importers/readImport'
import type { ImportDecision } from './ImportPreview'

/** Which option on the Import screen is at work, so its status shows there. */
export type ImportSource = 'cheesefork' | 'catalog'

type Importers = typeof import('@/services/importers/readImport')

interface PendingImport extends ImportedRange {
  /** The profile the import was started in, and is saved into. */
  profileId: string
}

/** "Imported Spring 2026: 3 new and 1 changed courses." */
function summarize(reports: SemesterReport[]): string {
  const parts = reports.flatMap(({ name, courses, datesChanged }) => {
    const semester = isolate(semesterLabel(name))
    const count = (status: string) => courses.filter((c) => c.status === status).length
    const [added, updated] = [count('new'), count('updated')]
    if (added + updated === 0) return datesChanged ? [t.import.semesterDates(semester)] : []
    return [t.import.courseCounts(semester, added, updated)]
  })
  return parts.length > 0 ? t.import.imported(parts.join(t.common.comma)) : t.import.upToDate
}

/** Reads courses from somewhere, keeps them for the preview, and saves what was chosen. */
export function useScheduleImport() {
  const session = useSession()
  const toast = useToast()
  const activeProfileId = useProfilesState((s) => s.activeProfileId)
  const [source, setSource] = useState<ImportSource | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [progress, setProgress] = useState<RangeProgress | null>(null)
  const [pending, setPending] = useState<PendingImport | null>(null)

  /** Nothing is saved before the user confirms it in the preview. */
  const read = async (
    from: ImportSource,
    message: string,
    failed: string,
    load: (importers: Importers, onProgress: typeof setProgress) => Promise<ImportedRange>,
  ) => {
    // Reading can take seconds, and another profile may be opened meanwhile.
    const profileId = session.profilesStore.getState().activeProfileId
    setSource(from)
    setBusy(true)
    setStatus(message)
    try {
      const result = await load(await import('@/services/importers/readImport'), setProgress)
      if (result.semesters.length === 0) {
        setStatus(t.import.noCourses)
        return
      }
      const { activeProfileId: active, profiles } = session.profilesStore.getState()
      const profile = profiles.find((p) => p.id === profileId)
      setPending(profile ? { ...result, profileId } : null)
      if (!profile) {
        setStatus(t.import.profileGone)
      } else if (active !== profileId) {
        setStatus(t.import.goBackTo(isolate(profileLabel(profile.name))))
      } else {
        setStatus(null)
      }
    } catch (e) {
      setStatus(e instanceof Error && e.name === 'ImportReadError' ? e.message : failed)
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const save = ({ choices, targetId }: ImportDecision) => {
    if (!pending) return
    const isFirst = session.appStore.getState().data.semesters.length === 0
    let reports: SemesterReport[] = []
    const saved = session.updateProfile(pending.profileId, (data) => {
      const result = applyImports(data, pending.semesters, choices, targetId)
      reports = result.reports
      return result.data
    })
    setPending(null)
    if (!saved) {
      setStatus(t.import.profileGone)
      return
    }
    const newest = sortSemesters(reports)[0]
    if (newest) session.appStore.getState().selectSemester(newest.semesterId)
    const skipped = pending.skipped.map(semesterLabel).join(t.common.comma)
    const summary = [summarize(reports), skipped ? t.import.skipped(skipped) : '']
      .filter(Boolean)
      .join(' ')
    if (isFirst) {
      // The app was empty until now, so show what it became.
      toast.success(t.import.finished, { description: summary })
      navigate({ screen: 'today' })
    } else {
      setStatus(summary)
    }
  }

  const cancel = () => {
    setPending(null)
    setStatus(t.import.cancelled)
  }

  return {
    read,
    save,
    cancel,
    busy,
    /** What to show in the preview, while its profile is open. */
    preview: pending?.profileId === activeProfileId ? pending.semesters : null,
    /** What the option `from` has to say. */
    statusOf: (from: ImportSource) =>
      source === from
        ? { busy, text: status, progress }
        : { busy: false, text: null, progress: null },
  }
}

export type ScheduleImport = ReturnType<typeof useScheduleImport>
