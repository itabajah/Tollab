import { useRef, useState } from 'react'
import { VALIDATION_LIMITS, type Course, type RecordingSort } from '@/domain/model'
import { canDeleteTab, canRenameTab, sortRecordings, tabLabel } from '@/domain/recordings'
import { useAppActions, useAppState } from '@/hooks/session'
import { useHighlight } from '@/hooks/useHighlight'
import { useUndoable } from '@/hooks/useUndoable'
import { useConfirm, usePrompt } from '@/components/ui/ConfirmProvider'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { AddRow, EmptyNote, Rows, Section, TextButton } from '@/components/ui/Section'
import { OptionGroup, OptionItem, OptionsMenu } from '@/components/ui/OptionsMenu'
import { BulkImportDialog } from '@/features/recordings/BulkImportDialog'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { RecordingRow } from './RecordingRow'

const SORTS: readonly RecordingSort[] = [
  'default',
  'name_asc',
  'name_desc',
  'unwatched_first',
  'watched_first',
  'manual',
]

const validateGroupName = (name: string) =>
  !name.trim()
    ? t.common.enterName
    : name.trim().length > VALIDATION_LIMITS.RECORDING_TAB_NAME_MAX
      ? t.recordings.nameTooLong(VALIDATION_LIMITS.RECORDING_TAB_NAME_MAX)
      : null

export function RecordingsSection({ course, focused }: { course: Course; focused: boolean }) {
  const showWatched = useAppState((s) => s.data.settings.showWatchedRecordings)
  const actions = useAppActions()
  const undoable = useUndoable()
  const prompt = usePrompt()
  const confirm = useConfirm()
  const [selected, setSelected] = useState('lectures')
  const [adding, setAdding] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useHighlight(ref, focused)

  const { tabs } = course.recordings
  const tab = tabs.find(({ id }) => id === selected) ?? tabs[0]
  if (!tab) return null
  const group = tabLabel(tab)

  const sort = course.recordingsSort[tab.id] ?? 'default'
  const sorted = sortRecordings(tab.items, sort)
  const visible = showWatched ? sorted : sorted.filter((item) => !item.watched)
  const watched = tab.items.filter((item) => item.watched).length
  const toWatch = tabs.reduce((n, { items }) => n + items.filter((i) => !i.watched).length, 0)

  const addGroup = async () => {
    const name = await prompt({
      title: t.recordings.addGroupTitle,
      label: t.common.name,
      saveLabel: t.recordings.addGroup,
      validate: validateGroupName,
    })
    if (name !== null) setSelected(actions.addRecordingTab(course.id, name))
  }
  const renameGroup = async () => {
    const name = await prompt({
      title: t.recordings.renameGroup,
      label: t.common.name,
      initialValue: tab.name,
      validate: validateGroupName,
    })
    if (name !== null) actions.renameRecordingTab(course.id, tab.id, name)
  }

  const removeAll = async () => {
    const agreed = await confirm({
      title: t.recordings.askRemoveAll,
      message: t.recordings.removeAllText(group, tab.items.length),
      confirmLabel: t.common.delete,
      dangerous: true,
    })
    if (!agreed) return
    undoable(t.recordings.removedAll(group), () => actions.clearRecordingTab(course.id, tab.id))
  }
  const removeGroup = async () => {
    const count = tab.items.length
    // An empty group is quickly made again.
    const agreed =
      count === 0 ||
      (await confirm({
        title: t.common.askDelete(group),
        message: t.recordings.removeAllText(group, count),
        confirmLabel: t.common.delete,
        dangerous: true,
      }))
    if (!agreed) return
    undoable(t.common.deleted(group), () => actions.deleteRecordingTab(course.id, tab.id))
  }

  return (
    <div ref={ref} className="rounded-control">
      <Section
        title={t.recordings.title}
        note={toWatch > 0 ? t.recordings.toWatch(toWatch) : null}
        action={
          <OptionsMenu label={t.recordings.options}>
            <OptionGroup
              label={t.recordings.order}
              value={sort}
              options={SORTS.map((value) => ({ value, label: t.recordings.sorts[value] }))}
              onChange={(next) => actions.setRecordingSort(course.id, tab.id, next)}
            />
            <OptionItem onSelect={() => setBulkOpen(true)}>{t.recordings.importList}</OptionItem>
            <OptionItem onSelect={() => void addGroup()}>{t.recordings.addGroupTitle}</OptionItem>
            {canRenameTab(tab.id) ? (
              <OptionItem onSelect={() => void renameGroup()}>
                {t.recordings.rename(group)}
              </OptionItem>
            ) : null}
            <OptionItem disabled={tab.items.length === 0} onSelect={() => void removeAll()}>
              {t.recordings.removeAll(group)}
            </OptionItem>
            {canDeleteTab(tab.id) ? (
              <OptionItem onSelect={() => void removeGroup()}>
                {t.recordings.delete(group)}
              </OptionItem>
            ) : null}
          </OptionsMenu>
        }
      >
        <div role="group" aria-label={t.recordings.groups} className="flex flex-wrap gap-2 py-1">
          {tabs.map((each) => (
            <button
              key={each.id}
              type="button"
              aria-pressed={each.id === tab.id}
              onClick={() => setSelected(each.id)}
              className={cn(
                'min-h-10 rounded-full border px-4 text-sm font-medium transition-colors',
                each.id === tab.id
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-line-strong text-ink hover:bg-inset',
              )}
            >
              <bdi>{tabLabel(each)}</bdi>
              {each.items.length > 0 ? (
                <span className="ms-1.5 font-normal opacity-75">{each.items.length}</span>
              ) : null}
            </button>
          ))}
        </div>

        {tab.items.length === 0 ? (
          <EmptyNote>{t.recordings.none}</EmptyNote>
        ) : visible.length === 0 ? (
          <EmptyNote>{t.recordings.allWatched}</EmptyNote>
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
            {showWatched ? t.recordings.hideWatched : t.recordings.showWatched(watched)}
          </TextButton>
        ) : null}
        {adding ? (
          <AddRecordingForm
            onAdd={(link) => actions.addRecording(course.id, tab.id, link)}
            onClose={() => setAdding(false)}
          />
        ) : (
          <AddRow onClick={() => setAdding(true)}>{t.recordings.add}</AddRow>
        )}
      </Section>
      <BulkImportDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        courseId={course.id}
        tabId={tab.id}
        tabName={group}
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
        label={t.recordings.videoLink}
        hint={t.recordings.linkHint}
        error={tooLong ? t.common.linkTooLong : null}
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
          {t.recordings.add}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t.common.close}
        </Button>
      </div>
    </form>
  )
}
