import { useId, type ReactNode } from 'react'
import { useSemester } from '@/hooks/useSemester'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { BackIcon } from '@/components/ui/icons'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { t } from '@/lib/i18n'
import { routeHref } from '@/lib/route'
import { CatalogImport } from './CatalogImport'
import { CheeseforkImport } from './CheeseforkImport'
import { ImportPreview } from './ImportPreview'
import { MoodleImport } from './MoodleImport'
import { useScheduleImport } from './useScheduleImport'

/** Every way to fill Tollab from somewhere else. */
export function ImportPage() {
  const semester = useSemester()
  const wide = useMediaQuery('(min-width: 1024px)')
  const schedule = useScheduleImport()

  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        {/* The sidebar is the way back in a wide window, once there is one. */}
        {wide && semester ? null : (
          <a
            href={routeHref({ screen: semester ? 'courses' : 'today' })}
            className="-ms-2 mb-1 inline-flex min-h-11 items-center gap-1 rounded-control pe-2 text-body text-ink"
          >
            <BackIcon />
            {semester ? t.import.backToCourses : t.common.back}
          </a>
        )}
        <PageHeader title={t.import.title} />
        <p className="mt-2 mb-6 text-ink-muted">{t.import.intro}</p>
        <div className="flex flex-col gap-4">
          <Option {...t.import.cheesefork}>
            <CheeseforkImport schedule={schedule} />
          </Option>
          {semester ? (
            <>
              <Option {...t.import.catalog}>
                <CatalogImport schedule={schedule} semester={semester} />
              </Option>
              <Option {...t.import.moodle}>
                <MoodleImport onDone={() => {}} />
              </Option>
            </>
          ) : (
            <p className="text-body text-ink-muted">{t.import.later}</p>
          )}
        </div>
      </div>
      {schedule.preview ? (
        <ImportPreview
          semesters={schedule.preview}
          onImport={schedule.save}
          onCancel={schedule.cancel}
        />
      ) : null}
    </Page>
  )
}

function Option({ title, gives, children }: { title: string; gives: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="rounded-card border border-line bg-panel p-5">
      <h2 id={id} className="text-lg font-semibold text-ink">
        {title}
      </h2>
      <p className="mb-3 font-medium text-ink">{gives}</p>
      {children}
    </section>
  )
}
