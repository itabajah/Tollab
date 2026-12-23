import { useMemo, useRef, useState } from 'react'
import { sortSemesters } from '@/domain/semester'
import { isolate } from '@/lib/bidi'
import { useAppState, useProfilesState, useSession } from '@/hooks/session'
import { useNow } from '@/hooks/useNow'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { useToast } from '@/components/ui/Toast'
import { applyImports, type SemesterReport } from '@/services/importers/applyImport'
import type { ImportedRange, RangeProgress } from '@/services/importers/readImport'
import { ImportPreview, type ImportDecision } from './ImportPreview'
import { SectionTitle } from './SectionTitle'

const BATCH_SEASONS = ['Winter', 'Spring', 'Summer'] as const
type BatchSeason = (typeof BATCH_SEASONS)[number]

/** Year choices for the batch range, relative to `now`: next year down to five back. */
function batchYearOptions(now: Date): number[] {
  const current = now.getFullYear()
  const years: number[] = []
  for (let y = current + 1; y >= current - 5; y--) years.push(y)
  return years
}

interface PendingImport extends ImportedRange {
  /** The profile the import was started in, and is saved into. */
  profileId: string
}

/** "3 new and 1 changed courses in Spring 2026" */
function summarize(reports: SemesterReport[]): string | null {
  const parts = reports.flatMap(({ name, courses, datesChanged }) => {
    const count = (status: string) => courses.filter((c) => c.status === status).length
    const [added, updated] = [count('new'), count('updated')]
    if (added + updated === 0) return datesChanged ? [`${isolate(name)}: semester dates`] : []
    return [`${isolate(name)}: ${added} new and ${updated} changed courses`]
  })
  return parts.length > 0 ? `Imported ${parts.join(', ')}.` : null
}

export function FetchDataTab({ onImported }: { onImported?: () => void }) {
  const session = useSession()
  const semester = useAppState((s) => s.data.semesters.find((x) => x.id === s.currentSemesterId))
  const activeProfileId = useProfilesState((s) => s.activeProfileId)
  const toast = useToast()
  const now = useNow()
  const fileInput = useRef<HTMLInputElement>(null)
  const [icsUrl, setIcsUrl] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<RangeProgress | null>(null)
  const [pending, setPending] = useState<PendingImport | null>(null)
  const [batch, setBatch] = useState(false)
  const years = useMemo(() => batchYearOptions(now), [now])
  const [startSeason, setStartSeason] = useState<BatchSeason>('Winter')
  const [startYear, setStartYear] = useState(years[years.length - 1]!)
  const [endSeason, setEndSeason] = useState<BatchSeason>('Winter')
  const [endYear, setEndYear] = useState(years[0]!)

  /** Reads an import and opens the preview. Nothing is saved before the user confirms it. */
  const read = async (
    message: string,
    failed: string,
    load: (importers: typeof import('@/services/importers/readImport')) => Promise<ImportedRange>,
  ) => {
    // Reading can take seconds, and another profile may be opened meanwhile.
    const profileId = session.profilesStore.getState().activeProfileId
    setBusy(true)
    setStatus(message)
    try {
      const result = await load(await import('@/services/importers/readImport'))
      if (result.semesters.length === 0) {
        setStatus('No courses found.')
        return
      }
      const { activeProfileId: active, profiles } = session.profilesStore.getState()
      const profile = profiles.find((p) => p.id === profileId)
      setPending(profile ? { ...result, profileId } : null)
      if (!profile) {
        setStatus('Nothing was imported: the profile it was for is no longer available.')
      } else if (active !== profileId) {
        setStatus(`Go back to the profile ${isolate(profile.name)} to finish the import.`)
      } else {
        setStatus(null)
      }
    } catch (e) {
      setStatus(e instanceof Error && e.name === 'ImportReadError' ? e.message : failed)
      toast.error('Import failed')
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const newSource = async () =>
    (await import('@/services/importers/catalogSource')).createCatalogSource()

  const LINK_FAILED = 'Could not fetch the schedule. Check the link, or open the file instead.'

  const fetchSchedule = () => {
    const url = icsUrl.trim()
    if (!url) {
      setStatus('Paste a Cheesefork calendar link first.')
      return
    }
    void read('Fetching schedule and course details…', LINK_FAILED, async (importers) => {
      const text = await importers.fetchCalendar(url)
      const fallback = semester?.name ?? ''
      return {
        semesters: [await importers.readCalendar(text, fallback, await newSource())],
        skipped: [],
      }
    })
  }

  const openFile = (file: File) =>
    void read('Reading the file…', 'Could not read this file.', async (importers) => ({
      semesters: [
        await importers.readCalendar(await file.text(), semester?.name ?? '', await newSource()),
      ],
      skipped: [],
    }))

  const fetchRange = () => {
    if (!icsUrl.trim()) {
      setStatus('Paste one Cheesefork calendar link (any semester) first.')
      return
    }
    void read('Fetching semesters and course details…', LINK_FAILED, async (importers) =>
      importers.readCalendarRange(
        icsUrl.trim(),
        { season: startSeason, year: startYear },
        { season: endSeason, year: endYear },
        await newSource(),
        { onProgress: setProgress },
      ),
    )
  }

  const fetchCatalog = () => {
    if (!semester) return
    void read(
      'Fetching course data from the Technion catalog…',
      'Could not fetch course data.',
      async (importers) => ({ semesters: [await importers.readCatalogFor(semester)], skipped: [] }),
    )
  }

  const save = ({ choices, targetId }: ImportDecision) => {
    if (!pending) return
    let reports: SemesterReport[] = []
    const saved = session.updateProfile(pending.profileId, (data) => {
      const result = applyImports(data, pending.semesters, choices, targetId)
      reports = result.reports
      return result.data
    })
    setPending(null)
    if (!saved) {
      setStatus('Nothing was imported: the profile it was for is no longer available.')
      toast.error('Import could not be saved')
      return
    }
    const newest = sortSemesters(reports)[0]
    if (newest) session.appStore.getState().selectSemester(newest.semesterId)
    const skipped = pending.skipped.length ? ` Skipped: ${pending.skipped.join(', ')}.` : ''
    setStatus(`${summarize(reports) ?? 'Everything was up to date.'}${skipped}`)
    toast.success('Import finished')
    onImported?.()
  }

  return (
    <div className="flex flex-col gap-4">
      {pending && pending.profileId === activeProfileId ? (
        <ImportPreview
          semesters={pending.semesters}
          onImport={save}
          onCancel={() => {
            setPending(null)
            setStatus('Import cancelled. Nothing was changed.')
          }}
        />
      ) : null}
      <div>
        <SectionTitle>Schedule from Cheesefork</SectionTitle>
        {!semester ? (
          <p className="mb-2 text-sm text-ink-muted">The semester is created from the schedule.</p>
        ) : null}
        <Field
          label="Cheesefork calendar link"
          hint="Export your calendar in Cheesefork. Signed in there you get a link; otherwise it downloads a file you can open here."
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
          onClick={fetchSchedule}
        >
          Import from link
        </Button>
        <Button
          className="ms-2 mt-2"
          variant="secondary"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          Open a file
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".ics,text/calendar"
          aria-label="Calendar file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            // Lets the same file be chosen again after it changed.
            e.target.value = ''
            if (file) openFile(file)
          }}
        />

        <label className="mt-3 flex cursor-pointer items-center gap-1.5 text-sm text-ink-muted">
          <input
            type="checkbox"
            checked={batch}
            disabled={busy}
            onChange={(e) => setBatch(e.target.checked)}
            className="size-4 accent-accent"
          />
          Import several semesters
        </label>

        {batch ? (
          <div className="mt-2 flex flex-col gap-3 rounded-xs border border-line bg-inset p-3">
            <p className="text-sm text-ink-muted">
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
              <Button variant="primary" loading={busy} onClick={fetchRange}>
                Import these semesters
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {semester ? (
        <div>
          <SectionTitle>Course details from the Technion</SectionTitle>
          <p className="mb-2 text-sm text-ink-muted">
            Fills missing points, lecturer, faculty, syllabus, exam dates and semester dates from
            the public Technion catalog, and shows exams that moved. This is part of every schedule
            import; use it to check again later, once exam dates are published. Exam dates need a
            semester name with a season and a year, like “Spring 2026”.
          </p>
          <Button variant="secondary" loading={busy} onClick={fetchCatalog}>
            Look for updates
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
            <p role="status" aria-live="polite" className="text-sm text-ink-muted">
              {progress.current}, {progress.completed} of {progress.total}
            </p>
          ) : status ? (
            <p role="status" aria-live="polite" className="text-sm text-ink-muted">
              {status}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
