import { createStore, type StoreApi } from 'zustand/vanilla'
import {
  applyChange,
  assistantView,
  readAnswer,
  type AssistantAnswer,
  type AssistantChange,
  type ChangeEffect,
} from '@/domain/assistant'
import { newId } from '@/domain/ids'
import type { Semester } from '@/domain/model'
import { semesterPhase } from '@/domain/semesterPhase'
import { formatYmd } from '@/lib/dates'
import {
  AssistantError,
  type AssistantClient,
  type AssistantImage,
  type AssistantProblem,
} from '@/services/assistant/client'
import { LockedFileError, type ReadFile } from '@/services/assistant/readFile'
import {
  emptyChat,
  loadAssistant,
  saveAssistant,
  type SavedChat,
} from '@/services/storage/assistant'
import type { StorageLike } from '@/services/storage/localStore'
import type { Session } from './session'

/**
 * - `waiting`: the student decides, as with deleting, files and the daily check
 * - `impossible`: what it was about has changed since
 */
export type CardState = 'waiting' | 'done' | 'undone' | 'skipped' | 'impossible'

export interface ChangeCard {
  id: string
  change: AssistantChange
  effect: ChangeEffect
  state: CardState
}

export interface ChatMessage {
  id: string
  from: 'student' | 'assistant'
  text: string
  /** The name of the file sent with it. */
  file?: string
  cards?: ChangeCard[]
  choices?: string[]
  /** Suggestions of the daily check, which nobody asked for. */
  check?: boolean
  /** Some changes of the answer could not be used. */
  partial?: boolean
  /** Only the first pages of the file were sent. */
  cut?: boolean
}

export type ChatProblem = AssistantProblem | 'file' | 'locked'

export interface AssistantState {
  /** The student turned it on. Nothing is sent before that. */
  on: boolean
  messages: ChatMessage[]
  busy: boolean
  /** Why the last message got no answer. */
  problem: ChatProblem | null
  /** There are suggestions the student hasn't seen. */
  unread: boolean
}

export interface AssistantController {
  store: StoreApi<AssistantState>
  turnOn: () => void
  /** Also forgets the chat. */
  turnOff: () => void
  clear: () => void
  /** False when nothing was sent. */
  send: (text: string, file?: File) => Promise<boolean>
  /** Asks again after a problem. */
  retry: () => Promise<boolean>
  accept: (messageId: string, cardId?: string) => void
  skip: (messageId: string, cardId: string) => void
  undo: (messageId: string, cardId: string) => void
  /** Undo works until the page is closed. */
  canUndo: (cardId: string) => boolean
  markRead: () => void
  /** Looks at the week once a day. Does nothing when it did today. */
  dailyCheck: () => Promise<void>
}

export interface AssistantControllerOptions {
  session: Session
  storage: StorageLike
  client: AssistantClient
  readFile: (file: File) => Promise<ReadFile>
  now?: () => Date
}

export const DAILY_CHECK = 'DAILY_CHECK'
/** The message when a file is sent without one. */
export const FILE_ONLY = 'FILE'
const MESSAGES_KEPT = 40
/** How much of the chat goes along with a question. */
const MESSAGES_SENT = 8

/** A message as the agent gets it, with what became of its changes. */
function chatLine({ from, text, file, cards }: ChatMessage): string {
  const what = cards?.map(({ change, state }) => `${state}: ${JSON.stringify(change)}`) ?? []
  return [
    `${from === 'student' ? 'Student' : 'You'}: ${text}`,
    ...(file ? [`(with the file ${file})`] : []),
    ...what.map((line) => `  change ${line}`),
  ].join('\n')
}

export function createAssistantController(
  options: AssistantControllerOptions,
): AssistantController {
  const { session, storage, client, readFile } = options
  const now = options.now ?? (() => new Date())
  const undos = new Map<string, () => boolean>()
  let checked = ''
  /** Goes up when the chat is replaced, so that a late answer doesn't land in another one. */
  let chat = 0
  let last: { text: string; file: File | undefined } | null = null

  const profileId = () => session.profilesStore.getState().activeProfileId

  const saved = (): { on: boolean; chat: SavedChat } => {
    const { on, profiles } = loadAssistant(storage)
    return { on, chat: profiles[profileId()] ?? emptyChat() }
  }
  const opened = (): AssistantState => {
    const { on, chat: mine } = saved()
    checked = mine.checked
    return {
      on,
      // Written by this app. A future form would be dropped with the key's version.
      messages: mine.messages as ChatMessage[],
      busy: false,
      problem: null,
      unread: mine.unread,
    }
  }

  const store = createStore<AssistantState>(opened)

  const save = () => {
    const { on, messages, unread } = store.getState()
    const all = loadAssistant(storage)
    const known = new Set(session.profilesStore.getState().profiles.map(({ id }) => id))
    saveAssistant(storage, {
      on,
      profiles: {
        ...Object.fromEntries(Object.entries(all.profiles).filter(([id]) => known.has(id))),
        [profileId()]: { messages, checked, unread },
      },
    })
  }
  const set = (patch: Partial<AssistantState>) => {
    store.setState(patch)
    save()
  }

  let open = profileId()
  session.profilesStore.subscribe(() => {
    // Another profile, or another account's data under the same one.
    if (profileId() === open && loadAssistant(storage).on === store.getState().on) return
    open = profileId()
    chat += 1
    last = null
    undos.clear()
    store.setState(opened())
  })

  const add = (message: Omit<ChatMessage, 'id'>) => {
    const messages = [...store.getState().messages, { id: newId(), ...message }]
    set({ messages: messages.slice(-MESSAGES_KEPT) })
  }
  const setCard = (messageId: string, cardId: string, state: CardState) =>
    set({
      messages: store.getState().messages.map((message) =>
        message.id === messageId && message.cards
          ? {
              ...message,
              cards: message.cards.map((card) => (card.id === cardId ? { ...card, state } : card)),
            }
          : message,
      ),
    })

  const semesterNow = (): Semester | undefined => {
    const { data, currentSemesterId } = session.appStore.getState()
    return data.semesters.find(({ id }) => id === currentSemesterId)
  }

  /** Makes a change in the open semester. Null when it can't be made. */
  const make = (cardId: string, change: AssistantChange): ChangeEffect | null => {
    const semester = semesterNow()
    if (!semester) return null
    const outcome = applyChange(semester, change, now())
    if (!outcome.ok) return null
    undos.set(
      cardId,
      session.undoable(() => {
        const { data, setData, touch } = session.appStore.getState()
        setData({
          ...data,
          semesters: data.semesters.map((s) => (s.id === semester.id ? outcome.semester : s)),
        })
        touch()
      }),
    )
    return outcome.effect
  }

  /**
   * Asks, and puts the answer in the chat. `ask` holds back every change until
   * the student agrees; otherwise only deleting waits.
   */
  const question = async (
    prompt: string,
    kind: 'chat' | 'file' | 'check',
    images: AssistantImage[] = [],
    cut = false,
  ): Promise<boolean> => {
    const semester = semesterNow()
    if (!semester) return false
    const started = chat
    // The question itself is the prompt, not part of what came before it.
    const before = store.getState().messages.slice(0, kind === 'check' ? undefined : -1)
    const context = [
      'SEMESTER',
      JSON.stringify(assistantView(semester, now(), session.language.getState().language)),
      'CHAT',
      before.slice(-MESSAGES_SENT).map(chatLine).join('\n') || '(none)',
    ].join('\n')

    // Now and then the model thinks for so long that its answer comes back empty or
    // cut off. Asking once more nearly always helps, so the student needn't.
    let answer: AssistantAnswer | null = null
    for (let attempt = 0; attempt < 2 && !answer; attempt++) {
      const output = await client.ask({ prompt, context, images })
      // Another profile or semester is open: the answer is about data that isn't there.
      if (chat !== started) return false
      if (semesterNow()?.id !== semester.id) return false
      answer = readAnswer(output)
      const empty = answer?.reply === '' && answer.changes.length === 0
      if (empty && kind !== 'check') answer = null
    }
    if (!answer) throw new AssistantError('failed')

    let partial = answer.unreadable > 0
    const cards = answer.changes.flatMap((change): ChangeCard[] => {
      const id = newId()
      const waits = kind !== 'chat' || change.type === 'delete_homework'
      if (!waits) {
        const effect = make(id, change)
        if (effect) return [{ id, change, effect, state: 'done' }]
      } else {
        const outcome = applyChange(semesterNow()!, change, now())
        if (outcome.ok) return [{ id, change, effect: outcome.effect, state: 'waiting' }]
        if (outcome.problem === 'nothingToChange') return []
      }
      partial = true
      return []
    })

    if (!answer.reply && cards.length === 0) {
      if (kind === 'check') return true
      throw new AssistantError('failed')
    }
    add({
      from: 'assistant',
      text: answer.reply,
      ...(cards.length > 0 ? { cards } : {}),
      // The list of a file has its own buttons.
      ...(kind === 'chat' && answer.choices.length > 0 ? { choices: answer.choices } : {}),
      ...(kind === 'check' ? { check: true } : {}),
      ...(partial && kind !== 'check' ? { partial } : {}),
      ...(cut ? { cut } : {}),
    })
    if (kind === 'check') set({ unread: true })
    return true
  }

  /** Sends what the student wrote, which is already in the chat. */
  const answerTo = async (text: string, file: File | undefined): Promise<boolean> => {
    const started = chat
    set({ busy: true, problem: null })
    let problem: ChatProblem | null = null
    try {
      const read = file
        ? await readFile(file).catch((error: unknown) => {
            problem = error instanceof LockedFileError ? 'locked' : 'file'
            return null
          })
        : { images: [], cut: false }
      if (
        read &&
        !(await question(text || FILE_ONLY, file ? 'file' : 'chat', read.images, read.cut))
      )
        problem = 'failed'
    } catch (error) {
      problem = error instanceof AssistantError ? error.problem : 'failed'
    }
    if (chat !== started) return true
    set({ busy: false, problem })
    return true
  }

  return {
    store,
    turnOn: () => set({ on: true }),
    turnOff() {
      chat += 1
      last = null
      undos.clear()
      checked = ''
      saveAssistant(storage, { on: false, profiles: {} })
      store.setState({ on: false, messages: [], busy: false, problem: null, unread: false })
    },
    clear() {
      chat += 1
      last = null
      undos.clear()
      set({ messages: [], busy: false, problem: null, unread: false })
    },

    async send(text, file) {
      const { on, busy } = store.getState()
      const said = text.trim()
      if (!on || busy || (!said && !file) || !semesterNow()) return false
      add({ from: 'student', text: said, ...(file ? { file: file.name } : {}) })
      last = { text: said, file }
      return answerTo(said, file)
    },
    async retry() {
      const { on, busy, messages } = store.getState()
      if (!on || busy || !last || messages.at(-1)?.from !== 'student') return false
      return answerTo(last.text, last.file)
    },

    accept(messageId, cardId) {
      const cards = store.getState().messages.find(({ id }) => id === messageId)?.cards ?? []
      for (const card of cards) {
        if (card.state !== 'waiting' || (cardId !== undefined && card.id !== cardId)) continue
        setCard(messageId, card.id, make(card.id, card.change) ? 'done' : 'impossible')
      }
    },
    skip: (messageId, cardId) => setCard(messageId, cardId, 'skipped'),
    undo(messageId, cardId) {
      const undo = undos.get(cardId)
      if (!undo) return
      undos.delete(cardId)
      undo()
      setCard(messageId, cardId, 'undone')
    },
    canUndo: (cardId) => undos.has(cardId),
    markRead() {
      if (store.getState().unread) set({ unread: false })
    },

    async dailyCheck() {
      const { on, busy } = store.getState()
      const semester = semesterNow()
      if (!on || busy || !semester || semester.courses.length === 0) return
      if (semesterPhase(semester, now()) === 'over') return
      const today = formatYmd(now())
      // Read again: another tab may have done it.
      if (saved().chat.checked === today) return
      const before = checked
      const started = chat
      checked = today
      set({ busy: true })
      try {
        await question(DAILY_CHECK, 'check')
      } catch (error) {
        // Tried again when Tollab next opens, unless the agent itself had trouble.
        const reached = error instanceof AssistantError && error.problem === 'failed'
        if (chat === started && !reached) checked = before
      }
      if (chat === started) set({ busy: false })
    },
  }
}
