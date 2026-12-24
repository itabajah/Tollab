import type { Semester } from '@/domain/model'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { ImportStatus } from './ImportStatus'
import type { ScheduleImport } from './useScheduleImport'

/** What the Technion publishes: details of the courses that are here, and new courses. */
export function CatalogImport({
  schedule: { read, busy, statusOf },
  semester,
}: {
  schedule: ScheduleImport
  semester: Semester
}) {
  const { openAddCourse } = useAppDialogs()

  const update = () =>
    void read('catalog', t.import.fetchingCatalog, t.import.catalogFailed, async (importers) => ({
      semesters: [await importers.readCatalogFor(semester)],
      skipped: [],
    }))

  return (
    <div>
      <p className="mb-3 text-body text-ink-muted">{t.import.catalogText}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || semester.courses.length === 0} onClick={update}>
          {t.import.lookForUpdates}
        </Button>
        <Button onClick={openAddCourse}>{t.import.findCourse}</Button>
      </div>
      <ImportStatus {...statusOf('catalog')} />
    </div>
  )
}
