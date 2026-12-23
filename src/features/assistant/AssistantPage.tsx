import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { OptionItem, OptionsMenu } from '@/components/ui/OptionsMenu'
import { CloseIcon, FileIcon, Spinner } from '@/components/ui/icons'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { useAssistant, useAssistantState } from '@/hooks/assistantContext'
import { t } from '@/lib/i18n'
import { textDirection } from '@/lib/textDirection'
import type { ChatMessage } from '@/store/assistantController'
import { ChangeCardView } from './ChangeCardView'

/** The chat with the assistant, or what it does and sends while it is off. */
export function AssistantPage() {
  const assistant = useAssistant()
  const on = useAssistantState((state) => state.on)
  if (!assistant) return null
  return (
    <Page>
      <div className="mx-auto max-w-3xl">
        <PageHeader title={t.menu.assistant}>
          {on ? (
            <OptionsMenu label={t.assistant.options}>
              <OptionItem onSelect={assistant.clear}>{t.assistant.clear}</OptionItem>
              <OptionItem onSelect={assistant.turnOff}>{t.assistant.turnOff}</OptionItem>
            </OptionsMenu>
          ) : null}
        </PageHeader>
        {on ? <Chat /> : <Intro onStart={assistant.turnOn} />}
      </div>
    </Page>
  )
}

function Intro({ onStart }: { onStart: () => void }) {
  return (
    <div className="mt-5 flex max-w-2xl flex-col gap-4 text-body leading-relaxed text-ink">
      <h2 className="text-xl font-semibold">{t.assistant.introTitle}</h2>
      <p>{t.assistant.intro}</p>
      <p>{t.assistant.daily}</p>
      <div className="rounded-control bg-inset px-4 py-3.5">
        <h3 className="font-semibold">{t.assistant.sentTitle}</h3>
        <p className="mt-1">{t.assistant.sent}</p>
        <p className="mt-2">{t.assistant.notSent}</p>
      </div>
      <Button variant="primary" className="self-start" onClick={onStart}>
        {t.assistant.turnOn}
      </Button>
    </div>
  )
}

function Chat() {
  const assistant = useAssistant()!
  const { messages, busy, problem, unread } = useAssistantState((state) => state)
  const end = useRef<HTMLDivElement>(null)
  const count = messages.length
  const first = useRef(true)

  useEffect(() => {
    if (unread) assistant.markRead()
  }, [assistant, unread])

  // The newest message is the one to read. Not for an empty chat, which starts at its top.
  useEffect(() => {
    if (count > 0)
      end.current?.scrollIntoView?.({ block: 'end', behavior: first.current ? 'auto' : 'smooth' })
    first.current = false
  }, [count, busy])

  const last = messages.at(-1)
  const choices = last?.from === 'assistant' ? (last.choices ?? []) : []
  const starters = count === 0 ? [t.assistant.urgent, t.assistant.plan] : []
  const chips = busy ? [] : [...choices, ...starters]
  return (
    <>
      <p className="mt-1 text-sm text-ink-muted">{t.assistant.sees}</p>
      <ol role="log" aria-label={t.assistant.chat} className="mt-6 flex flex-col gap-4">
        {messages.map((message) => (
          <Message key={message.id} message={message} />
        ))}
      </ol>
      {busy ? (
        <p role="status" className="mt-4 flex items-center gap-2 text-body text-ink-muted">
          <Spinner className="size-4" />
          {last?.from === 'student' && last.file ? t.assistant.readingFile : t.assistant.thinking}
        </p>
      ) : null}
      {problem ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 text-body text-error-text"
        >
          {t.assistant.problems[problem]}
          {problem !== 'file' && problem !== 'locked' && last?.from === 'student' ? (
            <Button size="sm" onClick={() => void assistant.retry()}>
              {t.assistant.retry}
            </Button>
          ) : null}
        </div>
      ) : null}
      {chips.length > 0 ? (
        <div className="mt-5 flex flex-wrap gap-2">
          {chips.map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => void assistant.send(text)}
              className="min-h-9 rounded-full bg-inset px-3.5 py-1.5 text-start text-sm text-ink transition-colors hover:bg-line"
            >
              <bdi>{text}</bdi>
            </button>
          ))}
        </div>
      ) : null}
      <Composer busy={busy} />
      <div ref={end} className="scroll-mb-28 lg:scroll-mb-6" />
    </>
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
  const waiting = cards.filter(({ state }) => state === 'waiting').length
  return (
    <li className="flex flex-col gap-2.5">
      <span className="sr-only">{`${t.menu.assistant}: `}</span>
      {check ? (
        <h2 className="text-sm font-semibold text-ink-muted">{t.assistant.dailyTitle}</h2>
      ) : null}
      {text ? (
        <p
          dir={textDirection(text)}
          className="max-w-[92%] text-body leading-relaxed break-words whitespace-pre-wrap text-ink"
        >
          {text}
        </p>
      ) : null}
      {cut ? <p className="text-sm text-ink-muted">{t.assistant.cut}</p> : null}
      {cards.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {cards.map((card) => (
            <ChangeCardView key={card.id} messageId={id} card={card} />
          ))}
        </ul>
      ) : null}
      {waiting > 1 ? (
        <Button
          variant="primary"
          size="sm"
          className="self-start"
          onClick={() => assistant.accept(id)}
        >
          {t.assistant.acceptAll(waiting)}
        </Button>
      ) : null}
      {partial ? <p className="text-sm text-ink-muted">{t.assistant.partial}</p> : null}
    </li>
  )
}

function Composer({ busy }: { busy: boolean }) {
  const assistant = useAssistant()!
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const ready = !busy && (text.trim() !== '' || file !== null)

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (!ready) return
    void assistant.send(text, file ?? undefined)
    setText('')
    setFile(null)
  }

  return (
    <form
      onSubmit={submit}
      className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] mt-4 bg-surface pt-1 pb-3 lg:bottom-0"
    >
      <div className="rounded-control border border-line-strong bg-panel p-1.5 focus-within:ring-2 focus-within:ring-focus">
        {file ? (
          <div className="flex items-center gap-2 ps-2 text-sm text-ink">
            <FileIcon size={18} />
            <bdi className="min-w-0 flex-1 truncate">{file.name}</bdi>
            <IconButton
              variant="ghost"
              aria-label={t.common.remove(file.name)}
              onClick={() => setFile(null)}
            >
              <CloseIcon />
            </IconButton>
          </div>
        ) : null}
        <div className="flex items-end gap-1">
          <IconButton
            variant="ghost"
            aria-label={t.assistant.addFile}
            onClick={() => picker.current?.click()}
          >
            <FileIcon size={21} />
          </IconButton>
          <input
            ref={picker}
            type="file"
            accept="application/pdf,image/*"
            hidden
            data-testid="assistant-file"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null)
              event.target.value = '' // so that the same file can be picked again
            }}
          />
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
            className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2.5 text-body text-ink outline-none placeholder:text-ink-muted"
          />
          <Button type="submit" variant="primary" disabled={!ready}>
            {t.assistant.send}
          </Button>
        </div>
      </div>
    </form>
  )
}
