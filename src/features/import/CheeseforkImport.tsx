import { useMemo, useRef, useState } from 'react'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Field, Input, Select } from '@/components/ui/Field'
import { TextButton } from '@/components/ui/Section'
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

const LINK_FAILED = 'Could not fetch the schedule. Check the link, or open the file instead.'

/** The schedule from the file or the link that Cheesefork exports. */
export function CheeseforkImport({ schedule }: { schedule: ScheduleImport }) {
  const semester = useSemester()
  const { read, busy, statusOf } = schedule
  const fileInput = useRef<HTMLInputElement>(null)
  const [byLink, setByLink] = useState(false)

  const openFile = (file: File) =>
    void read(
      'cheesefork',
      'Reading the file…',
      'Could not read this file.',
      async (importers) => ({
        semesters: [
          await importers.readCalendar(await file.text(), semester?.name ?? '', await newSource()),
        ],
        skipped: [],
      }),
    )

  return (
    <div>
      <p className="mb-3 text-[15px] text-ink-muted">
        Export your calendar in Cheesefork, then open the downloaded file here.
      </p>
      <div className="flex flex-wrap items-center gap-x-4">
        <Button variant="primary" disabled={busy} onClick={() => fileInput.current?.click()}>
          Open Cheesefork file
        </Button>
        {byLink ? null : (
          <TextButton onClick={() => setByLink(true)}>I have a link instead</TextButton>
        )}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".ics,text/calendar"
        aria-label="Cheesefork calendar file"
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
      setError('Paste a Cheesefork calendar link first.')
      return
    }
    if (several) {
      void read(
        'cheesefork',
        'Fetching semesters and course details…',
        LINK_FAILED,
        async (importers, onProgress) =>
          importers.readCalendarRange(url, from, to, await newSource(), { onProgress }),
      )
      return
    }
    void read(
      'cheesefork',
      'Fetching schedule and course details…',
      LINK_FAILED,
      async (importers) => {
        const text = await importers.fetchCalendar(url)
        return {
          semesters: [await importers.readCalendar(text, semester?.name ?? '', await newSource())],
          skipped: [],
        }
      },
    )
  }

  return (
    <form
      className="mt-4 flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Field
        label="Cheesefork calendar link"
        hint="Cheesefork gives a link when you are signed in there."
        error={error}
      >
        {(id) => (
          <Input
            id={id}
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
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ink">
        <Checkbox checked={several} onCheckedChange={setSeveral} />
        Import several semesters
      </label>
      {several ? (
        <>
          <p className="text-sm text-ink-muted">
            The link of any one semester is enough. The others are found from it.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TermField label="From" name="Start" years={years} value={from} onChange={setFrom} />
            <TermField label="To" name="End" years={years} value={to} onChange={setTo} />
          </div>
        </>
      ) : null}
      <div>
        <Button type="submit" loading={busy}>
          {several ? 'Import these semesters' : 'Import from link'}
        </Button>
      </div>
    </form>
  )
}

function TermField({
  label,
  name,
  years,
  value,
  onChange,
}: {
  label: string
  name: string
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
            aria-label={`${name} season`}
            value={value.season}
            onChange={(e) => onChange({ ...value, season: e.target.value as Term['season'] })}
          >
            {SEASONS.map((season) => (
              <option key={season}>{season}</option>
            ))}
          </Select>
          <Select
            className="flex-1"
            aria-label={`${name} year`}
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
