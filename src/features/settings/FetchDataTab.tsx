import { useMemo, useState } from 'react'
import { sortSemesters } from '@/domain/semester'
import type { AppData } from '@/domain/model'
import { isolate } from '@/lib/bidi'
import { useAppState, useSession } from '@/hooks/session'
import { useNow } from '@/hooks/useNow'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import { useToast } from '@/components/ui/Toast'
import {
  reconcileImport,
  removeOutdatedTimes,
  type OutdatedTime,
} from '@/services/importers/applyImport'
import type { BatchProgress } from '@/services/importers/runImport'
import { SectionTitle } from './SectionTitle'

const BATCH_SEASONS = ['Winter', 'Spring', 'Summer'] as const
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
type BatchSeason = (typeof BATCH_SEASONS)[number]

/** Year choices for the batch range, relative to `now`: next year down to five back. */
function batchYearOptions(now: Date): number[] {
  const current = now.getFullYear()
  const years: number[] = []
  for (let y = current + 1; y >= current - 5; y--) years.push(y)
  return years
}

export function FetchDataTab() {
  const session = useSession()
  const semester = useAppState((s) => s.data.semesters.find((x) => x.id === s.currentSemesterId))
  const toast = useToast()
  const confirm = useConfirm()
  const now = useNow()
  const [icsUrl, setIcsUrl] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<BatchProgress | null>(null)
  const [batch, setBatch] = useState(false)
  const years = useMemo(() => batchYearOptions(now), [now])
  const [startSeason, setStartSeason] = useState<BatchSeason>('Winter')
  const [startYear, setStartYear] = useState(years[years.length - 1]!)
  const [endSeason, setEndSeason] = useState<BatchSeason>('Winter')
  const [endYear, setEndYear] = useState(years[0]!)

  // A fetch can take seconds. Meanwhile the user may edit, a sync may land, or
  // another profile may be opened, so the result goes into the profile it was
  // started in, on top of whatever that profile holds by then.
  const startImport = () => {
    const profileId = session.profilesStore.getState().activeProfileId
    const snapshot = session.appStore.getState().data
    const isActive = () => session.profilesStore.getState().activeProfileId === profileId
    return {
      snapshot,
      isActive,
      /** Names the profile in messages, once another one is on screen. */
      into: () => {
        const profile = session.profilesStore.getState().profiles.find((p) => p.id === profileId)
        return profile && !isActive() ? ` into ${isolate(profile.name)}` : ''
      },
      save: (imported: AppData): boolean => {
        const saved = session.updateProfile(profileId, (fresh) =>
          reconcileImport(fresh, snapshot, imported, new Date()),
        )
        if (!saved) {
          setStatus('Nothing was imported: the profile it was for is no longer available.')
          toast.error('Import could not be saved')
        }
        return saved
      },
      /** A class that moved still has its old time. Only the user knows if it should stay. */
      askAboutOutdated: async (outdated: OutdatedTime[]) => {
        if (outdated.length === 0 || !isActive()) return
        const remove = await confirm({
          title: 'Remove Old Class Times?',
          message: 'These saved class times are not in the schedule you just fetched:',
          items: outdated.map(
            ({ courseName, slot }) =>
              `${isolate(courseName)}: ${DAY_LABELS[slot.day]} ${slot.start}–${slot.end}`,
          ),
          description: 'Keep them if you added them yourself.',
          confirmLabel: 'Remove',
          cancelLabel: 'Keep',
          dangerous: true,
        })
        if (remove) session.updateProfile(profileId, (d) => removeOutdatedTimes(d, outdated))
      },
    }
  }

  const fetchRange = async () => {
    if (!icsUrl.trim()) {
      setStatus('Paste one Cheesefork ICS link (any semester) first.')
      return
    }
    setBusy(true)
    setProgress(null)
    setStatus('Fetching semesters and course details…')
    const run = startImport()
    const { runBatchIcsImport, BatchIcsError } = await import('@/services/importers/runImport')
    try {
      const result = await runBatchIcsImport(
        run.snapshot,
        icsUrl.trim(),
        { season: startSeason, year: startYear },
        { season: endSeason, year: endYear },
        { semesterName: '', nowIso: now.toISOString(), onProgress: setProgress },
      )
      if (!run.save(result.data)) return
      if (result.imported.length === 0) {
        setStatus('No semesters found in that range.')
        toast.error('Batch import found nothing')
      } else {
        // Only switch selection when something was actually imported (sort is
        // newest-first); an empty range must not jump the user off their semester.
        const newest = sortSemesters(session.appStore.getState().data.semesters)[0]
        if (newest && run.isActive()) session.appStore.getState().selectSemester(newest.id)
        const skipped = result.skipped.length ? ` Skipped: ${result.skipped.join(', ')}.` : ''
        const enrichedTotal = result.imported.reduce((n, i) => n + i.enriched, 0)
        const enriched = enrichedTotal
          ? ` Enriched ${enrichedTotal} from the Technion catalog.`
          : ''
        const names = result.imported.map((i) => i.name).join(', ')
        setStatus(`Imported ${names}${run.into()}.${enriched}${skipped}`)
        toast.success(`Imported ${result.imported.length} semesters${run.into()}`)
        void run.askAboutOutdated(result.outdatedTimes)
      }
    } catch (e) {
      setStatus(
        e instanceof BatchIcsError ? e.message : 'Could not fetch that range. Check the link.',
      )
      toast.error('Batch import failed')
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const fetchSchedule = async () => {
    if (!icsUrl.trim()) {
      setStatus('Paste a Cheesefork ICS link first.')
      return
    }
    setBusy(true)
    setStatus('Fetching schedule and course details…')
    const run = startImport()
    try {
      const { runIcsImport } = await import('@/services/importers/runImport')
      const result = await runIcsImport(run.snapshot, icsUrl.trim(), {
        // With no active semester the importer names the new one from the ICS itself.
        semesterName: semester?.name ?? '',
        nowIso: now.toISOString(),
      })
      if (!run.save(result.data)) return
      // If we imported with no semester selected, switch to the one just created.
      if (!semester && run.isActive()) {
        session.appStore.getState().selectSemester(result.semesterId)
      }
      const { createdCourses, updatedCourses } = result.report
      const enriched = result.enrichedCount
        ? ` Enriched ${result.enrichedCount} from the Technion catalog.`
        : ''
      setStatus(
        `Imported ${createdCourses.length} new, updated ${updatedCourses.length} courses${run.into()}.${enriched}`,
      )
      toast.success(`Schedule imported${run.into()}`)
      void run.askAboutOutdated(result.report.outdatedTimes)
    } catch {
      setStatus('Could not fetch the schedule. Check the link and try again.')
      toast.error('Schedule import failed')
    } finally {
      setBusy(false)
    }
  }

  const fetchCatalog = async () => {
    if (!semester) return
    setBusy(true)
    setStatus('Fetching course data from the Technion catalog…')
    const run = startImport()
    try {
      const { runCatalogEnrichment } = await import('@/services/importers/runImport')
      const result = await runCatalogEnrichment(run.snapshot, semester.id, {
        nowIso: now.toISOString(),
      })
      if (!run.save(result.data)) return
      setStatus(`Updated ${result.updatedCount} courses${run.into()} from the catalog.`)
      toast.success(`Course data updated${run.into()}`)
    } catch {
      setStatus('Could not fetch course data.')
      toast.error('Course data fetch failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <SectionTitle>Import Schedule (Cheesefork)</SectionTitle>
        {!semester ? (
          <p className="mb-2 text-xs text-ink-faint">
            No semester yet — fetching a schedule creates one automatically from the link.
          </p>
        ) : null}
        <Field
          label="Cheesefork ICS link"
          hint="Paste the calendar export URL from cheesefork.cf — course details are pulled from the Technion automatically"
        >
          {(id) => (
            <Input
              id={id}
              value={icsUrl}
              placeholder="https://cheesefork.cf/…/calendar.ics"
              onChange={(e) => setIcsUrl(e.target.value)}
            />
          )}
        </Field>
        <Button
          className="mt-2"
          variant="primary"
          loading={busy}
          disabled={batch}
          onClick={() => void fetchSchedule()}
        >
          Fetch Schedule
        </Button>

        <label className="mt-3 flex cursor-pointer items-center gap-1.5 text-sm text-ink-muted">
          <input
            type="checkbox"
            checked={batch}
            disabled={busy}
            onChange={(e) => setBatch(e.target.checked)}
            className="size-4 accent-accent"
          />
          Fetch multiple semesters (batch)
        </label>

        {batch ? (
          <div className="mt-2 flex flex-col gap-3 rounded-xs border border-line bg-inset p-3">
            <p className="text-xs text-ink-faint">
              Uses the link above as a sample; each semester’s file is fetched from the same folder.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">
                {(id) => (
                  <div className="flex gap-2">
                    <Select
                      id={id}
                      aria-label="Start season"
                      value={startSeason}
                      onChange={(e) => setStartSeason(e.target.value as BatchSeason)}
                    >
                      {BATCH_SEASONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                    <Select
                      aria-label="Start year"
                      value={String(startYear)}
                      onChange={(e) => setStartYear(Number(e.target.value))}
                    >
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </Field>
              <Field label="To">
                {(id) => (
                  <div className="flex gap-2">
                    <Select
                      id={id}
                      aria-label="End season"
                      value={endSeason}
                      onChange={(e) => setEndSeason(e.target.value as BatchSeason)}
                    >
                      {BATCH_SEASONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                    <Select
                      aria-label="End year"
                      value={String(endYear)}
                      onChange={(e) => setEndYear(Number(e.target.value))}
                    >
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </Field>
            </div>
            <div>
              <Button variant="primary" loading={busy} onClick={() => void fetchRange()}>
                Fetch range
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {semester ? (
        <div>
          <SectionTitle>Enrich Course Data (Technion)</SectionTitle>
          <p className="mb-2 text-xs text-ink-faint">
            Fills missing points, lecturer, faculty, syllabus, and exam dates from the public
            Technion catalog — existing values are never overwritten. This runs automatically after
            a Cheesefork fetch; use it to re-check later (e.g. once exam dates are published). Exam
            dates need a semester name with a season and a year, like “Spring 2026”.
          </p>
          <Button variant="secondary" loading={busy} onClick={() => void fetchCatalog()}>
            Fetch Course Data
          </Button>
        </div>
      ) : null}

      {busy || status ? (
        <div className="flex flex-col gap-1.5">
          {busy ? (
            progress ? (
              <ProgressBar
                value={progress.completed}
                max={progress.total}
                label="Import progress"
              />
            ) : (
              <ProgressBar label="Working" />
            )
          ) : null}
          {busy && progress ? (
            <p role="status" aria-live="polite" className="text-xs text-ink-muted">
              {progress.current} · {progress.completed}/{progress.total}
            </p>
          ) : status ? (
            <p role="status" aria-live="polite" className="text-xs text-ink-muted">
              {status}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
