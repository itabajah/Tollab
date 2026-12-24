import { useState } from 'react'
import { VALIDATION_LIMITS, type RecordingItem } from '@/domain/model'
import { t } from '@/lib/i18n'
import { supportsInlinePreview } from '@/lib/videoEmbed'
import { safeHref } from '@/lib/safeHref'
import { useAppActions } from '@/hooks/session'
import { useOpenForms } from '@/hooks/useOpenForms'
import { useTicking } from '@/hooks/useTicking'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Field, Input } from '@/components/ui/Field'
import { Foldable } from '@/components/ui/Foldable'
import { PlayIcon } from '@/components/ui/icons'
import { EmbedPreview } from '@/features/recordings/EmbedPreview'
import { cn } from '@/lib/cn'

const linkClass =
  'flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-ink hover:underline'

/** A recording to tick off. Watch plays it here when it can; the name opens the details. */
export function RecordingRow({
  courseId,
  tabId,
  item,
  onMove,
}: {
  courseId: string
  tabId: string
  item: RecordingItem
  onMove: ((delta: -1 | 1) => void) | undefined
}) {
  const { toggleRecording } = useAppActions()
  const undoable = useUndoable()
  const [ticking, tick] = useTicking()
  const [playing, setPlaying] = useState(false)
  const forms = useOpenForms()
  const editing = forms.isOpen(item.id)
  const name = item.name || t.recordings.untitled

  const toggle = () => {
    const edit = () => toggleRecording(courseId, tabId, item.id)
    if (item.watched) edit()
    else tick(() => undoable(t.recordings.watchedToast(name), edit))
  }

  return (
    <li>
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 py-1">
        <Checkbox
          checked={item.watched || ticking}
          aria-label={t.recordings.isWatched(name)}
          onCheckedChange={toggle}
        />
        <button
          type="button"
          aria-expanded={editing}
          aria-label={t.recordings.editNamed(name)}
          onClick={() => forms.toggle(item.id)}
          className={cn(
            'min-h-11 min-w-0 flex-1 basis-24 rounded-xs text-start font-medium break-words hover:underline',
            item.watched ? 'text-ink-muted' : 'text-ink',
          )}
        >
          <bdi>{name}</bdi>
        </button>
        {item.slideLink ? (
          <a href={safeHref(item.slideLink)} target="_blank" rel="noreferrer" className={linkClass}>
            {t.recordings.slides}
          </a>
        ) : null}
        {!item.videoLink ? null : supportsInlinePreview(item.videoLink) ? (
          <button
            type="button"
            aria-expanded={playing}
            aria-label={playing ? t.recordings.closeNamed(name) : t.recordings.watchNamed(name)}
            onClick={() => setPlaying((p) => !p)}
            className={linkClass}
          >
            {playing ? null : <PlayIcon />}
            {playing ? t.common.close : t.recordings.watch}
          </button>
        ) : (
          <a
            href={safeHref(item.videoLink)}
            target="_blank"
            rel="noreferrer"
            aria-label={t.recordings.watchNamed(name)}
            className={linkClass}
          >
            <PlayIcon />
            {t.recordings.watch}
          </a>
        )}
      </div>
      {playing ? (
        <div className="mb-3">
          <EmbedPreview url={item.videoLink} />
        </div>
      ) : null}
      {forms.has(item.id) ? (
        <Foldable open={editing}>
          <RecordingEditor
            courseId={courseId}
            tabId={tabId}
            item={item}
            onMove={onMove}
            onClose={() => forms.close(item.id)}
          />
        </Foldable>
      ) : null}
    </li>
  )
}

function RecordingEditor({
  courseId,
  tabId,
  item,
  onMove,
  onClose,
}: {
  courseId: string
  tabId: string
  item: RecordingItem
  onMove: ((delta: -1 | 1) => void) | undefined
  onClose: () => void
}) {
  const { updateRecording, removeRecording } = useAppActions()
  const undoable = useUndoable()
  const [name, setName] = useState(item.name)
  const [videoLink, setVideoLink] = useState(item.videoLink)
  const [slideLink, setSlideLink] = useState(item.slideLink)
  const tooLong = (url: string) =>
    url.trim().length > VALIDATION_LIMITS.URL_MAX ? t.common.linkTooLong : null

  return (
    <form
      className="mb-4 flex flex-col gap-4 rounded-card bg-inset p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (tooLong(videoLink) || tooLong(slideLink)) return
        updateRecording(courseId, tabId, item.id, {
          name: name.trim(),
          videoLink: videoLink.trim(),
          slideLink: slideLink.trim(),
        })
        onClose()
      }}
    >
      <Field label={t.common.name}>
        {(id) => (
          <Input id={id} dir="auto" value={name} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Field label={t.recordings.videoLink} error={tooLong(videoLink)}>
        {(id) => (
          <Input
            id={id}
            dir="ltr"
            value={videoLink}
            onChange={(e) => setVideoLink(e.target.value)}
          />
        )}
      </Field>
      <Field label={t.recordings.slidesLink} error={tooLong(slideLink)}>
        {(id) => (
          <Input
            id={id}
            dir="ltr"
            value={slideLink}
            onChange={(e) => setSlideLink(e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {t.common.save}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t.common.cancel}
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
            undoable(t.common.deleted(item.name || t.recordings.aRecording), () =>
              removeRecording(courseId, tabId, item.id),
            )
          }
        >
          {t.common.delete}
        </Button>
      </div>
    </form>
  )
}
