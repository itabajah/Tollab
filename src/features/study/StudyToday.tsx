import { useMemo } from 'react'
import { collectExams, examTitle } from '@/domain/examMode'
import type { Semester } from '@/domain/model'
import { semesterStudy } from '@/domain/studyPlan'
import { formatYmd } from '@/lib/dates'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { examHref } from '@/lib/route'
import { useProfilesState, useStudyTimer } from '@/hooks/session'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Rows, Section } from '@/components/ui/Section'
import { PlayIcon } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { StudyTimerCard } from './StudyTimerCard'
import { hoursText, useStudyActions } from './useStudyActions'

/** Today's study sessions, each with a timer to start. Nothing when none are planned. */
export function StudyToday({ semester, now }: { semester: Semester; now: Date }) {
  const today = formatYmd(now)
  const { plan } = useMemo(() => semesterStudy(semester, today), [semester, today])
  const profileId = useProfilesState((s) => s.activeProfileId)
  const saved = useStudyTimer((s) => s.timer)
  const { setDone, start } = useStudyActions()

  const timer = saved?.profileId === profileId && saved.semesterId === semester.id ? saved : null
  const exams = new Map(
    collectExams(semester, { includeHidden: true }).map((exam) => [exam.id, exam]),
  )
  const sessions = plan.sessions.filter((s) => s.date === today && s.id !== timer?.session.id)
  if (sessions.length === 0 && !timer) return null
  const open = sessions.filter((s) => !s.done)
  const left = open.reduce((sum, s) => sum + s.hours, 0)

  return (
    <Section title={t.study.today} note={left > 0 ? t.study.planned(hoursText(left)) : null}>
      {timer ? <StudyTimerCard timer={timer} exam={exams.get(timer.session.examId)} /> : null}
      <Rows>
        {sessions.map((session) => {
          const exam = exams.get(session.examId)
          if (!exam) return null
          const name = examTitle(exam)
          const href = examHref(exam)
          return (
            <li key={session.id} className="flex min-h-14 items-center gap-3 py-1">
              <Checkbox
                aria-label={t.study.studiedFor(name)}
                checked={session.done}
                onCheckedChange={(done) => setDone(semester.id, session, done)}
              />
              <span
                aria-hidden="true"
                {...courseColors(exam.color)}
                className="course-colors size-2.5 shrink-0 rounded-full bg-course"
              />
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'font-medium break-words',
                    session.done ? 'text-ink-muted line-through' : 'text-ink',
                  )}
                >
                  {href ? (
                    <a href={href} className="hover:underline">
                      <bdi>{exam.name}</bdi>
                    </a>
                  ) : (
                    <bdi>{exam.name}</bdi>
                  )}
                </span>
                <span className="block text-sm text-ink-muted">
                  {exam.label ? (
                    <>
                      <bdi>{exam.label}</bdi>
                      {t.common.comma}
                    </>
                  ) : null}
                  {hoursText(session.hours)}
                </span>
              </span>
              {session.done || timer ? null : (
                <Button
                  aria-label={t.study.startFor(name)}
                  onClick={() => start(semester.id, session)}
                >
                  <PlayIcon />
                  {t.study.start}
                </Button>
              )}
            </li>
          )
        })}
      </Rows>
    </Section>
  )
}
