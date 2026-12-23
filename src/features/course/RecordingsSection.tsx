import { useRef, useState } from 'react'
import { VALIDATION_LIMITS, type Course, type RecordingSort } from '@/domain/model'
import { canDeleteTab, canRenameTab, sortRecordings } from '@/domain/recordings'
import { useAppActions, useAppState } from '@/hooks/session'
import { useHighlight } from '@/hooks/useHighlight'
import { useUndoable } from '@/hooks/useUndoable'
import { usePrompt } from '@/components/ui/ConfirmProvider'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { AddRow, EmptyNote, Rows, Section, TextButton } from '@/components/ui/Section'
import { OptionGroup, OptionItem, OptionsMenu } from '@/components/ui/OptionsMenu'
import { BulkImportDialog } from '@/features/recordings/BulkImportDialog'
import { cn } from '@/lib/cn'
import { RecordingRow } from './RecordingRow'

const SORTS: ReadonlyArray<{ value: RecordingSort; label: string }> = [
  { value: 'default', label: 'By number' },
  { value: 'name_asc', label: 'Name, A to Z' },
  { value: 'name_desc', label: 'Name, Z to A' },
  { value: 'unwatched_first', label: 'Not watched first' },
  { value: 'watched_first', label: 'Watched first' },
  { value: 'manual', label: 'My own order' },
]

const validateGroupName = (name: string) =>
  !name.trim()
    ? 'Enter a name'
    : name.trim().length > VALIDATION_LIMITS.RECORDING_TAB_NAME_MAX
      ? `Use up to ${VALIDATION_LIMITS.RECORDING_TAB_NAME_MAX} characters`
      : null

export function RecordingsSection({ course, focused }: { course: Course; focused: boolean }) {
  const showWatched = useAppState((s) => s.data.settings.showWatchedRecordings)
  const actions = useAppActions()
  const undoable = useUndoable()
  const prompt = usePrompt()
  const [selected, setSelected] = useState('lectures')
  const [adding, setAdding] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useHighlight(ref, focused)

  const { tabs } = course.recordings
  const tab = tabs.find((t) => t.id === selected) ?? tabs[0]
  if (!tab) return null

  const sort = course.recordingsSort[tab.id] ?? 'default'
  const sorted = sortRecordings(tab.items, sort)
  const visible = showWatched ? sorted : sorted.filter((item) => !item.watched)
  const watched = tab.items.filter((item) => item.watched).length
  const toWatch = tabs.reduce((n, t) => n + t.items.filter((i) => !i.watched).length, 0)

  const addGroup = async () => {
    const name = await prompt({
      title: 'Add a group',
      label: 'Name',
      saveLabel: 'Add group',
      validate: validateGroupName,
    })
    if (name !== null) setSelected(actions.addRecordingTab(course.id, name))
  }
  const renameGroup = async () => {
    const name = await prompt({
      title: 'Rename group',
      label: 'Name',
      initialValue: tab.name,
      validate: validateGroupName,
    })
    if (name !== null) actions.renameRecordingTab(course.id, tab.id, name)
  }

  return (
    <div ref={ref} className="rounded-control">
      <Section
        title="Recordings"
        note={toWatch > 0 ? `${toWatch} to watch` : null}
        action={
          <OptionsMenu label="Recording options">
            <OptionGroup
              label="Order"
              value={sort}
              options={SORTS}
              onChange={(next) => actions.setRecordingSort(course.id, tab.id, next)}
            />
            <OptionItem onSelect={() => setBulkOpen(true)}>Import a playlist or folder</OptionItem>
            <OptionItem onSelect={() => void addGroup()}>Add a group</OptionItem>
            {canRenameTab(tab.id) ? (
              <OptionItem onSelect={() => void renameGroup()}>Rename {tab.name}</OptionItem>
            ) : null}
            <OptionItem
              disabled={tab.items.length === 0}
              onSelect={() =>
                undoable(`Removed all of ${tab.name}`, () =>
                  actions.clearRecordingTab(course.id, tab.id),
                )
              }
            >
              Remove all of {tab.name}
            </OptionItem>
            {canDeleteTab(tab.id) ? (
              <OptionItem
                onSelect={() =>
                  undoable(`Deleted ${tab.name}`, () =>
                    actions.deleteRecordingTab(course.id, tab.id),
                  )
                }
              >
                Delete {tab.name}
              </OptionItem>
            ) : null}
          </OptionsMenu>
        }
      >
        <div role="group" aria-label="Recording groups" className="flex flex-wrap gap-2 py-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === tab.id}
              onClick={() => setSelected(t.id)}
              className={cn(
                'min-h-10 rounded-full border px-4 text-sm font-medium transition-colors',
                t.id === tab.id
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-line-strong text-ink hover:bg-inset',
              )}
            >
              <bdi>{t.name}</bdi>
              {t.items.length > 0 ? (
                <span className="ms-1.5 font-normal opacity-75">{t.items.length}</span>
              ) : null}
            </button>
          ))}
        </div>

        {tab.items.length === 0 ? (
          <EmptyNote>No recordings here yet.</EmptyNote>
        ) : visible.length === 0 ? (
          <EmptyNote>You watched them all.</EmptyNote>
        ) : null}
        <Rows>
          {visible.map((item) => (
            <RecordingRow
              key={item.id}
              courseId={course.id}
              tabId={tab.id}
              item={item}
              onMove={
                sort === 'manual'
                  ? (delta) => actions.moveRecording(course.id, tab.id, item.id, delta)
                  : undefined
              }
            />
          ))}
        </Rows>
        {watched > 0 ? (
          <TextButton
            onClick={() => actions.updateSettings({ showWatchedRecordings: !showWatched })}
          >
            {showWatched ? 'Hide watched' : `Show ${watched} watched`}
          </TextButton>
        ) : null}
        {adding ? (
          <AddRecordingForm
            onAdd={(link) => actions.addRecording(course.id, tab.id, link)}
            onClose={() => setAdding(false)}
          />
        ) : (
          <AddRow onClick={() => setAdding(true)}>Add recording</AddRow>
        )}
      </Section>
      <BulkImportDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        courseId={course.id}
        tabId={tab.id}
        tabName={tab.name}
      />
    </div>
  )
}

function AddRecordingForm({
  onAdd,
  onClose,
}: {
  onAdd: (link: string) => void
  onClose: () => void
}) {
  const [link, setLink] = useState('')
  const tooLong = link.trim().length > VALIDATION_LIMITS.URL_MAX
  return (
    <form
      className="mt-1 flex flex-col gap-3 rounded-card bg-inset p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!link.trim() || tooLong) return
        onAdd(link.trim())
        setLink('')
      }}
    >
      <Field
        label="Video link"
        hint="From YouTube, Panopto or anywhere else"
        error={tooLong ? 'This link is too long to save' : null}
      >
        {(id) => (
          <Input
            id={id}
            dir="ltr"
            inputMode="url"
            autoFocus
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
        )}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!link.trim()}>
          Add recording
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
    </form>
  )
}
