import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { CloseIcon, FileIcon, Spinner } from '@/components/ui/icons'
import { useAssistant, useAssistantState } from '@/hooks/assistantContext'
import { useNow } from '@/hooks/useNow'
import { useRoute } from '@/hooks/useRoute'
import { useSemester } from '@/hooks/useSemester'
import { useMoodleFile } from '@/features/import/useMoodleFile'
import { useConnect } from '@/features/sync/useConnect'
import { cn } from '@/lib/cn'
import { formatClock } from '@/lib/dates'
import { t } from '@/lib/i18n'
import { textDirection } from '@/lib/textDirection'
import { needsLook, type ChatMessage, type ChatProblem } from '@/store/assistantController'
import { ChangeCardView } from './ChangeCardView'
import { PHONE_SIZE } from './phoneSize'
import { useFileDrop } from './useFileDrop'

const CHIP =
  'chip min-h-11 lg:min-h-9 rounded-full bg-inset px-3.5 py-1.5 text-start text-sm text-ink transition-colors hover:bg-line'

/** From here on it is worth knowing how many messages are left today. */
const FEW_LEFT = 5

/** Whether asking the same again could help. */
const canRetry = (problem: ChatProblem, resting: boolean) =>
  !['file', 'locked', 'limit', 'siteLimit'].includes(problem) && !(problem === 'resting' && resting)

/** Nothing the student did or can do anything about: said calmly, not in red. */
const isCalm = (problem: ChatProblem) =>
  ['resting', 'limit', 'siteLimit', 'busy', 'signIn'].includes(problem)

const FILE_KINDS = 'application/pdf,image/*,.ics,text/calendar'

/** Some systems don't know the type of a file, so its name counts too. */
const isCalendar = ({ name, type }: File) => type === 'text/calendar' || /\.ics$/i.test(name)
const isForAgent = ({ name, type }: File) =>
  type === 'application/pdf' || type.startsWith('image/') || /\.pdf$/i.test(name)

/** What was said, and the field to say more. It fills its screen, or a panel over another one. */
export function Chat({ inPanel = false }: { inPanel?: boolean }) {
  const assistant = useAssistant()!
  const { messages, busy, writing, looking, problem, unread, left, restUntil } = useAssistantState(
    (state) => state,
  )
  const { connect, connecting } = useConnect()
  const resting = useNow().getTime() < restUntil
  const usedUp = problem === 'limit' || problem === 'siteLimit'
  const route = useRoute()
  const openCourse = route.screen === 'course' ? route.courseId : undefined
  const [file, setFile] = useState<File | null>(null)
  /** Something to know about the file that was just added. */
  const [hint, setHint] = useState<string | null>(null)
  const semester = useSemester()
  const moodle = useMoodleFile(semester, (summary) => {
    if (summary) assistant.note(summary)
  })
  const picker = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const count = messages.length
  const first = useRef(true)

  useEffect(() => {
    if (unread) assistant.markRead()
  }, [assistant, unread])

  useEffect(() => assistant.wake(), [assistant])

  /** A PDF or a picture goes with the next message. A calendar is read right here. */
  const take = ([added, ...others]: readonly File[]) => {
    if (!added) return
    moodle.clearStatus()
    setHint(others.length > 0 ? t.assistant.oneFile : null)
    if (isCalendar(added)) {
      if (semester && semester.courses.length > 0) void moodle.open(added)
      else setHint(t.moodle.needsCourses)
    } else if (isForAgent(added)) setFile(added)
    else setHint(t.assistant.problems.file)
  }
  const dropping = useFileDrop(take, moodle.preview === null)
  const notice = hint ?? moodle.status

  const isWriting = writing !== ''
  // The newest message is the one to read. Not for an empty chat, which starts at its top.
  useEffect(() => {
    if (count > 0)
      end.current?.scrollIntoView?.({ block: 'end', behavior: first.current ? 'auto' : 'smooth' })
    first.current = false
  }, [count, busy, isWriting])

  const last = messages.at(-1)
  const choices = last?.from === 'assistant' ? (last.choices ?? []) : []
  const said = (
    <>
      <p className="mt-1 text-sm text-ink-muted">{t.assistant.sees}</p>
      <div role="log" aria-label={t.assistant.chat} className="mt-6">
        <ol className="flex flex-col gap-4">
          {messages.map((message) => (
            <Message key={message.id} message={message} />
          ))}
        </ol>
      </div>
      {writing ? (
        // Read out once it is whole, as a message of the chat.
        <div aria-hidden="true" className="mt-4">
          <Reply text={writing} />
        </div>
      ) : null}
      {busy ? (
        <p role="status" className="mt-4 flex items-center gap-2 text-body text-ink-muted">
          <Spinner className="size-4" />
          {looking
            ? t.assistant.looking
            : last?.from === 'student' && last.file
              ? t.assistant.readingFile
              : t.assistant.thinking}
        </p>
      ) : null}
      {problem ? (
        <div
          role="alert"
          className={cn(
            'mt-4 flex flex-wrap items-center gap-3 text-body',
            isCalm(problem) ? 'text-ink-muted' : 'text-error-text',
          )}
        >
          <span>
            {t.assistant.problems[problem]}
            {problem === 'resting' && resting
              ? ` ${t.assistant.tryAfter(formatClock(new Date(restUntil + 60_000)))}`
              : null}
          </span>
          {problem === 'signIn' ? (
            <Button
              size="sm"
              className={PHONE_SIZE}
              loading={connecting}
              onClick={() => void connect().then((done) => done && assistant.retry())}
            >
              {t.sync.signIn}
            </Button>
          ) : last?.from === 'student' && canRetry(problem, resting) ? (
            <Button size="sm" className={PHONE_SIZE} onClick={() => void assistant.retry()}>
              {t.assistant.retry}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  )

  // Not while they can't lead to an answer.
  const chips =
    busy || resting || usedUp ? null : (
      <div className="flex flex-wrap gap-2">
        {(choices.length > 0 ? choices : [t.assistant.urgent, t.assistant.plan]).map((text) => (
          <button
            key={text}
            type="button"
            onClick={() => void assistant.send(text, undefined, openCourse)}
            className={CHIP}
          >
            <bdi>{text}</bdi>
          </button>
        ))}
        {choices.length === 0 ? (
          <button type="button" onClick={() => picker.current?.click()} className={CHIP}>
            {t.assistant.syllabus}
          </button>
        ) : null}
      </div>
    )

  const composer = (
    <>
      <input
        ref={picker}
        type="file"
        accept={FILE_KINDS}
        hidden
        data-testid="assistant-file"
        onChange={(event) => {
          take([...(event.target.files ?? [])])
          event.target.value = '' // so that the same file can be picked again
        }}
      />
      <Composer
        busy={busy}
        file={file}
        onPickFile={() => picker.current?.click()}
        onRemoveFile={() => setFile(null)}
        onSend={(text) => {
          void assistant.send(text, file ?? undefined, openCourse)
          setFile(null)
          setHint(null)
          moodle.clearStatus()
        }}
      />
      {notice ? (
        <p role="status" className="mt-1.5 text-sm text-ink-muted">
          {notice}
        </p>
      ) : null}
      {left !== null && left <= FEW_LEFT && !usedUp ? (
        <p className="mt-1.5 text-sm text-ink-muted">{t.assistant.left(left)}</p>
      ) : null}
      {dropping ? (
        <div
          data-testid="assistant-drop"
          className={cn(
            'pointer-events-none inset-3 z-50 flex items-center justify-center rounded-card border-2 border-dashed border-accent bg-panel/95 p-6 text-center text-lg font-semibold text-ink',
            inPanel ? 'absolute' : 'fixed',
          )}
        >
          {t.assistant.dropHere}
        </div>
      ) : null}
      {moodle.preview}
    </>
  )

  if (inPanel) {
    return (
      <>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
          {said}
          <div ref={end} />
        </div>
        <div className="flex flex-col gap-3 border-t border-line px-4 pt-3 pb-4">
          {chips}
          {composer}
        </div>
      </>
    )
  }
  return (
    <>
      {said}
      {chips ? <div className="mt-5">{chips}</div> : null}
      <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] mt-4 bg-page pt-1 pb-3 lg:bottom-0">
        {composer}
      </div>
      <div ref={end} className="scroll-mb-28 lg:scroll-mb-6" />
    </>
  )
}

function Reply({ text }: { text: string }) {
  return (
    <p
      dir={textDirection(text)}
      className="max-w-[92%] text-body leading-relaxed break-words whitespace-pre-wrap text-ink"
    >
      {text}
    </p>
  )
}

function Message({ message }: { message: ChatMessage }) {
  const assistant = useAssistant()!
  const { id, from, text, file, cards = [], check, partial, cut } = message
  if (from === 'student') {
    return (
      <li className="ms-auto w-fit max-w-[85%] rounded-[18px] rounded-ee-[6px] bg-accent px-4 py-2.5 text-body break-words whitespace-pre-wrap text-on-accent">
        <span className="sr-only">{`${t.assistant.you}: `}</span>
        {file ? (
          <span className="flex items-center gap-2 font-medium">
            <FileIcon size={18} />
            <bdi className="min-w-0 break-all">{file}</bdi>
          </span>
        ) : null}
        <span dir={textDirection(text)}>{text}</span>
      </li>
    )
  }
  const waiting = cards.filter(({ state }) => state === 'waiting')
  const sure = waiting.filter((card) => !needsLook(card)).length
  const undoable = cards.filter((card) => assistant.canUndo(card.id)).length
  return (
    <li className="flex flex-col gap-2.5">
      <span className="sr-only">{`${t.menu.assistant}: `}</span>
      {check ? (
        <h2 className="!text-sm font-semibold text-ink-muted">{t.assistant.dailyTitle}</h2>
      ) : null}
      {text ? <Reply text={text} /> : null}
      {cut ? <p className="text-sm text-ink-muted">{t.assistant.cut}</p> : null}
      {cards.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {cards.map((card) => (
            <ChangeCardView key={card.id} messageId={id} card={card} />
          ))}
        </ul>
      ) : null}
      {sure > 1 ? (
        <Button
          variant="primary"
          size="sm"
          className={cn('self-start', PHONE_SIZE)}
          onClick={() => assistant.accept(id)}
        >
          {sure === waiting.length ? t.assistant.acceptAll(sure) : t.assistant.acceptSure(sure)}
        </Button>
      ) : null}
      {undoable > 1 ? (
        <Button
          size="sm"
          className={cn('self-start', PHONE_SIZE)}
          onClick={() => assistant.undo(id)}
        >
          {t.assistant.undoAll(undoable)}
        </Button>
      ) : null}
      {partial ? <p className="text-sm text-ink-muted">{t.assistant.partial}</p> : null}
    </li>
  )
}

function Composer({
  busy,
  file,
  onPickFile,
  onRemoveFile,
  onSend,
}: {
  busy: boolean
  file: File | null
  onPickFile: () => void
  onRemoveFile: () => void
  onSend: (text: string) => void
}) {
  const [text, setText] = useState('')
  const ready = !busy && (text.trim() !== '' || file !== null)

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (!ready) return
    onSend(text)
    setText('')
  }

  return (
    <form onSubmit={submit}>
      <div className="rounded-control border border-line-strong bg-panel p-1.5 focus-within:ring-2 focus-within:ring-focus">
        {file ? (
          <div className="flex items-center gap-2 ps-2 text-sm text-ink">
            <FileIcon size={18} />
            <bdi className="min-w-0 flex-1 truncate">{file.name}</bdi>
            <IconButton
              variant="ghost"
              aria-label={t.common.remove(file.name)}
              onClick={onRemoveFile}
            >
              <CloseIcon />
            </IconButton>
          </div>
        ) : null}
        <div className="flex flex-wrap items-end justify-end gap-1">
          <IconButton variant="ghost" aria-label={t.assistant.addFile} onClick={onPickFile}>
            <FileIcon size={21} />
          </IconButton>
          <textarea
            dir="auto"
            rows={1}
            value={text}
            aria-label={t.assistant.placeholder}
            placeholder={t.assistant.placeholder}
            maxLength={2000}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // While a word is being composed, Enter belongs to the keyboard.
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              submit()
            }}
            className="field-sizing-content max-h-40 min-h-11 min-w-24 flex-1 resize-none bg-transparent px-1.5 py-2.5 text-body text-ink outline-none placeholder:text-ink-muted"
          />
          <Button type="submit" variant="primary" disabled={!ready}>
            {t.assistant.send}
          </Button>
        </div>
      </div>
    </form>
  )
}
