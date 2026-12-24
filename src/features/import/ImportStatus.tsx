import { ProgressBar } from '@/components/ui/ProgressBar'
import { semesterLabel } from '@/domain/semester'
import { t } from '@/lib/i18n'
import type { ScheduleImport } from './useScheduleImport'

/** How an import is going, or how it ended. */
export function ImportStatus({ busy, text, progress }: ReturnType<ScheduleImport['statusOf']>) {
  return (
    <div className="mt-3 flex flex-col gap-1.5 empty:hidden">
      {busy ? (
        <ProgressBar
          label={progress ? t.import.progress : t.import.working}
          {...(progress ? { value: progress.completed, max: progress.total } : {})}
        />
      ) : null}
      {text ? (
        <p role="status" className="text-body text-ink">
          {busy && progress
            ? t.import.progressOf(
                semesterLabel(progress.current),
                progress.completed,
                progress.total,
              )
            : text}
        </p>
      ) : null}
    </div>
  )
}
