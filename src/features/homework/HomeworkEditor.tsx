import { useState } from 'react'
import { VALIDATION_LIMITS, type Homework, type HomeworkGroup } from '@/domain/model'
import { t } from '@/lib/i18n'
import { readNumber } from '@/lib/readNumber'
import { safeHref } from '@/lib/safeHref'
import { useAppActions } from '@/hooks/session'
import { useUndoable } from '@/hooks/useUndoable'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, TextArea } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { CloseIcon } from '@/components/ui/icons'

/** The name a link gets when it is added, saved in English. */
const NUMBERED = /^Link (\d+)$/

function linkName(label: string): string {
  const number = NUMBERED.exec(label)?.[1]
  return number ? t.homework.linkNumber(Number(number)) : label || t.homework.aLink
}

/** Everything about one piece of homework. Changes save as they are typed. */
export function HomeworkEditor({
  courseId,
  groups,
  homework,
  onMove,
  onClose,
}: {
  courseId: string
  /** The kinds of homework that count toward the course's grade. */
  groups: readonly HomeworkGroup[]
  homework: Homework
  onMove: ((delta: -1 | 1) => void) | undefined
  onClose: () => void
}) {
  const { updateHomework, removeHomework, addHomeworkLink, removeHomeworkLink } = useAppActions()
  const undoable = useUndoable()
  const toast = useToast()
  const [linkUrl, setLinkUrl] = useState('')
  // The store ignores a blank title, so the field keeps its own while it is empty.
  const [titleDraft, setTitleDraft] = useState<string | null>(null)
  const update = (patch: Parameters<typeof updateHomework>[2]) =>
    updateHomework(courseId, homework.id, patch)

  const addLink = () => {
    const url = linkUrl.trim()
    if (!url) return
    if (url.length > VALIDATION_LIMITS.URL_MAX) {
      toast.error(t.common.linkTooLong)
      return
    }
    addHomeworkLink(courseId, homework.id, url)
    setLinkUrl('')
  }

  return (
    <div className="mb-4 flex flex-col gap-4 rounded-card bg-inset p-4">
      <Field label={t.homework.titleField}>
        {(id) => (
          <Input
            id={id}
            dir="auto"
            value={titleDraft ?? homework.title}
            maxLength={VALIDATION_LIMITS.HOMEWORK_TITLE_MAX}
            onChange={(e) => {
              const title = e.target.value
              setTitleDraft(title.trim() ? null : title)
              update({ title })
            }}
            onBlur={() => setTitleDraft(null)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.homework.dueDate}>
          {(id) => (
            <Input
              id={id}
              type="date"
              value={homework.dueDate}
              onChange={(e) => update({ dueDate: e.target.value })}
            />
          )}
        </Field>
        <Field label={t.common.timeOptional}>
          {(id) => (
            <Input
              id={id}
              type="time"
              value={homework.dueTime}
              disabled={!homework.dueDate}
              onChange={(e) => update({ dueTime: e.target.value })}
            />
          )}
        </Field>
      </div>
      {groups.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.magen.group}>
            {(id) => (
              <Select
                id={id}
                value={groups.some((g) => g.id === homework.groupId) ? homework.groupId : ''}
                onChange={(e) => update({ groupId: e.target.value })}
              >
                <option value="">{t.magen.noGroup}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <MarkField mark={homework.mark} onChange={(mark) => update({ mark })} />
        </div>
      ) : null}
      <Field label={t.common.notes}>
        {(id) => (
          <TextArea
            id={id}
            dir="auto"
            value={homework.notes}
            maxLength={VALIDATION_LIMITS.NOTES_MAX}
            onChange={(e) => update({ notes: e.target.value })}
          />
        )}
      </Field>
      <Field label={t.homework.links}>
        {(id) => (
          <>
            {homework.links.length > 0 ? (
              <ul>
                {homework.links.map((link, index) => (
                  <li key={index} className="flex min-h-11 items-center gap-2">
                    <a
                      href={safeHref(link.url)}
                      target="_blank"
                      rel="noreferrer"
                      title={link.url}
                      className="min-w-0 flex-1 truncate text-body text-ink underline underline-offset-[3px]"
                    >
                      <bdi>{NUMBERED.test(link.label) ? link.url : link.label || link.url}</bdi>
                    </a>
                    <IconButton
                      variant="ghost"
                      aria-label={t.common.remove(linkName(link.label))}
                      onClick={() => removeHomeworkLink(courseId, homework.id, index)}
                    >
                      <CloseIcon width={16} height={16} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            ) : null}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                addLink()
              }}
            >
              <Input
                id={id}
                dir="ltr"
                inputMode="url"
                placeholder={t.homework.pasteLink}
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
              />
              <Button type="submit" disabled={!linkUrl.trim()}>
                {t.homework.addLink}
              </Button>
            </form>
          </>
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={onClose}>
          {t.common.close}
        </Button>
        {onMove ? (
          <>
            <Button onClick={() => onMove(-1)}>{t.common.moveUp}</Button>
            <Button onClick={() => onMove(1)}>{t.common.moveDown}</Button>
          </>
        ) : null}
        <Button
          variant="danger"
          className="ms-auto"
          onClick={() =>
            undoable(t.common.deleted(homework.title), () => removeHomework(courseId, homework.id))
          }
        >
          {t.common.delete}
        </Button>
      </div>
    </div>
  )
}

const MARK_MAX = 200

/** Saves as it is typed; what isn't a mark stays in the field and isn't saved. */
function MarkField({
  mark,
  onChange,
}: {
  mark: number | null
  onChange: (mark: number | null) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const read = (text: string) => readNumber(text, MARK_MAX)
  const wrong = draft !== null && draft.trim() !== '' && read(draft) === null
  return (
    <Field label={t.magen.mark} error={wrong ? t.magen.enterMark : null}>
      {(id) => (
        <Input
          id={id}
          inputMode="decimal"
          value={draft ?? (mark === null ? '' : String(mark))}
          aria-invalid={wrong || undefined}
          onChange={(e) => {
            const text = e.target.value
            setDraft(text)
            if (!text.trim()) onChange(null)
            else if (read(text) !== null) onChange(read(text))
          }}
          onBlur={() => {
            if (!wrong) setDraft(null)
          }}
        />
      )}
    </Field>
  )
}
