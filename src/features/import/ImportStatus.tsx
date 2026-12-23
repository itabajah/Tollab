import { ProgressBar } from '@/components/ui/ProgressBar'
import type { ScheduleImport } from './useScheduleImport'

/** How an import is going, or how it ended. */
export function ImportStatus({ busy, text, progress }: ReturnType<ScheduleImport['statusOf']>) {
  return (
    <div className="mt-3 flex flex-col gap-1.5 empty:hidden">
      {busy ? (
        <ProgressBar
          label={progress ? 'Import progress' : 'Working'}
          {...(progress ? { value: progress.completed, max: progress.total } : {})}
        />
      ) : null}
      {text ? (
        <p role="status" className="text-[15px] text-ink">
          {busy && progress
            ? `${progress.current}, ${progress.completed} of ${progress.total}`
            : text}
        </p>
      ) : null}
    </div>
  )
}
