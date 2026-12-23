import { useMemo, useRef, useState } from 'react'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Field, Input, Select } from '@/components/ui/Field'
import { TextButton } from '@/components/ui/Section'
import { t } from '@/lib/i18n'
import { ImportStatus } from './ImportStatus'
import type { ScheduleImport } from './useScheduleImport'

const SEASONS = ['Winter', 'Spring', 'Summer'] as const
interface Term {
  season: (typeof SEASONS)[number]
  year: number
}

/** Year choices for a range, relative to `now`: next year down to five back. */
const yearOptions = (now: Date) => Array.from({ length: 7 }, (_, i) => now.getFullYear() + 1 - i)

const newSource = async () =>
  (await import('@/services/importers/catalogSource')).createCatalogSource()

/** The schedule from the file or the link that Cheesefork exports. */
export function CheeseforkImport({ schedule }: { schedule: ScheduleImport }) {
  const semester = useSemester()
  const { read, busy, statusOf } = schedule
  const fileInput = useRef<HTMLInputElement>(null)
  const [byLink, setByLink] = useState(false)

  const openFile = (file: File) =>
    void read('cheesefork', t.import.readingFile, t.import.fileFailed, async (importers) => ({
      semesters: [
        await importers.readCalendar(await file.text(), semester?.name ?? '', await newSource()),
      ],
      skipped: [],
    }))

  return (
    <div>
      <p className="mb-3 text-body text-ink-muted">{t.import.cheeseforkText}</p>
      <div className="flex flex-wrap items-center gap-x-4">
        <Button variant="primary" disabled={busy} onClick={() => fileInput.current?.click()}>
          {t.import.openCheesefork}
        </Button>
        {byLink ? null : (
          <TextButton onClick={() => setByLink(true)}>{t.import.haveLink}</TextButton>
        )}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".ics,text/calendar"
        aria-label={t.import.cheeseforkFile}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          // Lets the same file be chosen again after it changed.
          e.target.value = ''
          if (file) openFile(file)
        }}
      />
      {byLink ? <LinkForm schedule={schedule} /> : null}
      <ImportStatus {...statusOf('cheesefork')} />
    </div>
  )
}

function LinkForm({ schedule: { read, busy } }: { schedule: ScheduleImport }) {
  const semester = useSemester()
  const now = useNow()
  const years = useMemo(() => yearOptions(now), [now])
  const [link, setLink] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [several, setSeveral] = useState(false)
  const [from, setFrom] = useState<Term>({ season: 'Winter', year: years.at(-1)! })
  const [to, setTo] = useState<Term>({ season: 'Winter', year: years[0]! })

  const submit = () => {
    const url = link.trim()
    if (!url) {
      setError(t.import.pasteFirst)
      return
    }
    if (several) {
      void read(
        'cheesefork',
        t.import.fetchingSemesters,
        t.import.linkFailed,
        async (importers, onProgress) =>
          importers.readCalendarRange(url, from, to, await newSource(), { onProgress }),
      )
      return
    }
    void read('cheesefork', t.import.fetchingSchedule, t.import.linkFailed, async (importers) => {
      const text = await importers.fetchCalendar(url)
      return {
        semesters: [await importers.readCalendar(text, semester?.name ?? '', await newSource())],
        skipped: [],
      }
    })
  }

  return (
    <form
      className="mt-4 flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Field label={t.import.link} hint={t.import.linkHint} error={error}>
        {(id) => (
          <Input
            id={id}
            dir="ltr"
            value={link}
            autoFocus
            placeholder="https://cheesefork.cf/…/calendar.ics"
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setLink(e.target.value)
              setError(null)
            }}
          />
        )}
      </Field>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body text-ink">
        <Checkbox checked={several} onCheckedChange={setSeveral} />
        {t.import.several}
      </label>
      {several ? (
        <>
          <p className="text-sm text-ink-muted">{t.import.severalHint}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TermField
              label={t.import.from}
              seasonLabel={t.import.startSeason}
              yearLabel={t.import.startYear}
              years={years}
              value={from}
              onChange={setFrom}
            />
            <TermField
              label={t.import.to}
              seasonLabel={t.import.endSeason}
              yearLabel={t.import.endYear}
              years={years}
              value={to}
              onChange={setTo}
            />
          </div>
        </>
      ) : null}
      <div>
        <Button type="submit" loading={busy}>
          {several ? t.import.importThese : t.import.importFromLink}
        </Button>
      </div>
    </form>
  )
}

function TermField({
  label,
  seasonLabel,
  yearLabel,
  years,
  value,
  onChange,
}: {
  label: string
  seasonLabel: string
  yearLabel: string
  years: number[]
  value: Term
  onChange: (term: Term) => void
}) {
  return (
    <Field label={label}>
      {(id) => (
        <div className="flex gap-2">
          <Select
            id={id}
            className="flex-1"
            aria-label={seasonLabel}
            value={value.season}
            onChange={(e) => onChange({ ...value, season: e.target.value as Term['season'] })}
          >
            {SEASONS.map((season) => (
              <option key={season} value={season}>
                {t.seasons[season]}
              </option>
            ))}
          </Select>
          <Select
            className="flex-1"
            aria-label={yearLabel}
            value={value.year}
            onChange={(e) => onChange({ ...value, year: Number(e.target.value) })}
          >
            {years.map((year) => (
              <option key={year}>{year}</option>
            ))}
          </Select>
        </div>
      )}
    </Field>
  )
}
