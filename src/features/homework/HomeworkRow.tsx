import { useRef, useState } from 'react'
import type { Course, Homework } from '@/domain/model'
import { useAppActions } from '@/hooks/session'
import { useTicking } from '@/hooks/useTicking'
import { useHighlight } from '@/hooks/useHighlight'
import { useUndoable } from '@/hooks/useUndoable'
import { Checkbox } from '@/components/ui/Checkbox'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { DueTag } from './DueTag'
import { HomeworkEditor } from './HomeworkEditor'

/** A piece of homework to tick off; its title opens the details in place. */
export function HomeworkRow({
  course,
  homework,
  now,
  showCourse = false,
  highlight = false,
  onMove,
}: {
  course: Course
  homework: Homework
  now: Date
  /** Name the course, on screens that mix several. */
  showCourse?: boolean
  /** Scroll here and open the details. */
  highlight?: boolean
  /** Given when the list is in the user's own order. */
  onMove?: ((delta: -1 | 1) => void) | undefined
}) {
  const { toggleHomework } = useAppActions()
  const undoable = useUndoable()
  const [ticking, tick] = useTicking()
  const [open, setOpen] = useState(highlight)
  const [wasHighlighted, setWasHighlighted] = useState(highlight)
  if (highlight !== wasHighlighted) {
    setWasHighlighted(highlight)
    if (highlight) setOpen(true)
  }
  const ref = useRef<HTMLLIElement>(null)
  useHighlight(ref, highlight)

  const toggle = () => {
    const edit = () => toggleHomework(course.id, homework.id)
    if (homework.completed) edit()
    else tick(() => undoable(t.homework.ticked(homework.title), edit))
  }

  return (
    <li ref={ref}>
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 py-1.5">
        <Checkbox
          checked={homework.completed || ticking}
          aria-label={homework.title}
          onCheckedChange={toggle}
        />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="group min-h-11 min-w-0 flex-1 basis-24 rounded-xs text-start"
        >
          <span
            className={cn(
              'block font-medium break-words group-hover:underline',
              homework.completed ? 'text-ink-muted' : 'text-ink',
            )}
          >
            <bdi>{homework.title}</bdi>
          </span>
          {showCourse ? (
            <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-note text-ink-muted">
              <span
                aria-hidden="true"
                {...courseColors(course.color)}
                className="course-colors size-2 shrink-0 rounded-full bg-course"
              />
              <bdi className="truncate">{course.name}</bdi>
            </span>
          ) : null}
        </button>
        <DueTag homework={homework} now={now} />
      </div>
      {open ? (
        <HomeworkEditor
          courseId={course.id}
          groups={course.homeworkGroups}
          homework={homework}
          onMove={onMove}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </li>
  )
}
