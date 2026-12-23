import { useEffect, useState } from 'react'
import type { ExamNode } from '@/domain/examMode'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import type { StudyTimer } from '@/services/storage/studyTimer'
import { remainingMs } from '@/store/studyTimerStore'
import { courseColors } from '@/lib/courseColor'
import { useStudyActions } from './useStudyActions'

/** "1:05:09", or "05:09" under an hour. */
function countdownText(ms: number): string {
  const total = Math.ceil(ms / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const hours = Math.floor(total / 3600)
  const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
  return hours > 0 ? `${hours}:${rest}` : rest
}

const buttonClass =
  'min-h-11 rounded-control bg-white/15 px-4 text-body font-medium transition-colors hover:bg-white/25'

/** The session being timed, in the color of its course. */
export function StudyTimerCard({ timer, exam }: { timer: StudyTimer; exam: ExamNode | undefined }) {
  const { pause, resume, finishTimer, stopTimer } = useStudyActions()
  const [now, setNow] = useState(() => Date.now())
  const running = timer.since !== null

  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [running])

  const left = remainingMs(timer, now)
  const share = 1 - left / (timer.session.hours * 3_600_000)

  return (
    <div
      {...courseColors(exam?.color ?? '')}
      className="course-colors relative my-1 overflow-hidden rounded-card bg-course-hero text-white"
    >
      <div
        aria-hidden="true"
        className="absolute inset-y-0 start-0 bg-black/25"
        style={{ width: `${share * 100}%` }}
      />
      <div className="relative flex flex-col gap-1 p-4">
        <p className="text-body">
          {fill(t.study.studyingFor, {
            exam: <bdi className="font-semibold">{exam?.name ?? t.study.anExam}</bdi>,
          })}
          {exam?.label ? (
            <>
              {t.common.comma}
              <bdi>{exam.label}</bdi>
            </>
          ) : null}
        </p>
        <p role="timer" className="text-3xl font-bold tabular-nums">
          {countdownText(left)}{' '}
          <span className="ms-1 text-base font-medium">
            {running ? t.study.left : t.study.leftPaused}
          </span>
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={buttonClass} onClick={running ? pause : resume}>
            {running ? t.study.pause : t.study.resume}
          </button>
          <button type="button" className={buttonClass} onClick={finishTimer}>
            {t.common.done}
          </button>
          <button type="button" className={buttonClass} onClick={stopTimer}>
            {t.study.stopEarly}
          </button>
        </div>
      </div>
    </div>
  )
}
