import { useMemo, useState } from 'react'
import { semesterMap } from '@/domain/semesterMap'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { SemesterMenu } from '@/features/semesters/SemesterMenu'
import { Button } from '@/components/ui/Button'
import { EmptyNote, TextButton } from '@/components/ui/Section'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { CalendarExportDialog } from './CalendarExportDialog'
import { SemesterViews } from '@/features/layout/SemesterViews'
import { SemesterMap } from './SemesterMap'

export function SemesterPage() {
  const semester = useSemester()
  const now = useNow()
  const wide = useMediaQuery('(min-width: 1024px)')
  const { openEditSemester } = useAppDialogs()
  const [exporting, setExporting] = useState(false)
  const weeks = useMemo(() => (semester ? semesterMap(semester, now) : []), [semester, now])
  if (!semester) return null

  return (
    <Page>
      <PageHeader title={t.semester.title}>
        <SemesterMenu className="-me-3 font-medium" />
      </PageHeader>
      {wide ? null : <SemesterViews />}
      {semester.startDate && semester.endDate ? null : (
        <p className="mt-2 text-body text-ink-muted">
          {fill(t.semester.noDates, {
            add: (
              <TextButton className="!text-body" onClick={openEditSemester}>
                {t.semester.addDates}
              </TextButton>
            ),
          })}
        </p>
      )}
      <div className="panel mt-4">
        {semester.courses.length === 0 || weeks.length === 0 ? (
          <EmptyNote>{t.semester.empty}</EmptyNote>
        ) : (
          <SemesterMap semester={semester} weeks={weeks} sideways={wide} />
        )}
      </div>
      <Button className="mt-8" onClick={() => setExporting(true)}>
        {t.semester.export}
      </Button>
      <CalendarExportDialog semester={semester} open={exporting} onOpenChange={setExporting} />
    </Page>
  )
}
