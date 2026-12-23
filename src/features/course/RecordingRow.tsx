import { useState } from 'react'
import { VALIDATION_LIMITS, type RecordingItem } from '@/domain/model'
import { supportsInlinePreview } from '@/lib/videoEmbed'
import { safeHref } from '@/lib/safeHref'
import { useAppActions } from '@/hooks/session'
import { useTicking } from '@/hooks/useTicking'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Field, Input } from '@/components/ui/Field'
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
  const [editing, setEditing] = useState(false)
  const name = item.name || 'Untitled recording'

  const toggle = () => {
    const edit = () => toggleRecording(courseId, tabId, item.id)
    if (item.watched) edit()
    else tick(() => undoable(`Watched: ${name}`, edit))
  }

  return (
    <li>
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 py-1">
        <Checkbox
          checked={item.watched || ticking}
          aria-label={`${name} watched`}
          onCheckedChange={toggle}
        />
        <button
          type="button"
          aria-expanded={editing}
          aria-label={`Edit ${name}`}
          onClick={() => setEditing((e) => !e)}
          className={cn(
            'min-h-11 min-w-0 flex-1 basis-24 rounded-xs text-start font-medium break-words hover:underline',
            item.watched ? 'text-ink-muted' : 'text-ink',
          )}
        >
          <bdi>{name}</bdi>
        </button>
        {item.slideLink ? (
          <a href={safeHref(item.slideLink)} target="_blank" rel="noreferrer" className={linkClass}>
            Slides
          </a>
        ) : null}
        {!item.videoLink ? null : supportsInlinePreview(item.videoLink) ? (
          <button
            type="button"
            aria-expanded={playing}
            aria-label={playing ? `Close ${name}` : `Watch ${name}`}
            onClick={() => setPlaying((p) => !p)}
            className={linkClass}
          >
            {playing ? null : <PlayIcon />}
            {playing ? 'Close' : 'Watch'}
          </button>
        ) : (
          <a
            href={safeHref(item.videoLink)}
            target="_blank"
            rel="noreferrer"
            aria-label={`Watch ${name}`}
            className={linkClass}
          >
            <PlayIcon />
            Watch
          </a>
        )}
      </div>
      {playing ? (
        <div className="mb-3">
          <EmbedPreview url={item.videoLink} />
        </div>
      ) : null}
      {editing ? (
        <RecordingEditor
          courseId={courseId}
          tabId={tabId}
          item={item}
          onMove={onMove}
          onClose={() => setEditing(false)}
        />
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
    url.trim().length > VALIDATION_LIMITS.URL_MAX ? 'This link is too long to save' : null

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
      <Field label="Name">
        {(id) => (
          <Input id={id} dir="auto" value={name} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Field label="Video link" error={tooLong(videoLink)}>
        {(id) => (
          <Input
            id={id}
            dir="ltr"
            value={videoLink}
            onChange={(e) => setVideoLink(e.target.value)}
          />
        )}
      </Field>
      <Field label="Slides link" error={tooLong(slideLink)}>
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
          Save
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {onMove ? (
          <>
            <Button onClick={() => onMove(-1)}>Move up</Button>
            <Button onClick={() => onMove(1)}>Move down</Button>
          </>
        ) : null}
        <Button
          variant="danger"
          className="ms-auto"
          onClick={() =>
            undoable(`Deleted ${item.name || 'recording'}`, () =>
              removeRecording(courseId, tabId, item.id),
            )
          }
        >
          Delete
        </Button>
      </div>
    </form>
  )
}
