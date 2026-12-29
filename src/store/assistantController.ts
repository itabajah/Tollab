import { createStore, type StoreApi } from 'zustand/vanilla'
import {
  applyChange,
  assistantView,
  isFromFile,
  mayBeFromFile,
  readAnswer,
  replySoFar,
  type AssistantAnswer,
  type AssistantChange,
  type ChangeEffect,
  type ChangeOutcome,
  type NewCourse,
} from '@/domain/assistant'
import { dateDoubt, type DateDoubt } from '@/domain/dateDoubt'
import { canonicalCourseNumber } from '@/domain/courseIdentity'
import { newId } from '@/domain/ids'
import type { Semester } from '@/domain/model'
import { semesterPhase } from '@/domain/semesterPhase'
import { CONSENT } from '@/lib/assistantCompanies'
import { formatYmd } from '@/lib/dates'
import {
  AssistantError,
  type AssistantClient,
  type AssistantImage,
  type AssistantProblem,
} from '@/services/assistant/client'
import type { CourseCatalog, CourseLookup } from '@/services/assistant/courseCatalog'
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
  /** The semester it is about. Missing in chats from before it was kept. */
  semesterId?: string
  /** What looks wrong about its date. */
  doubt?: DateDoubt
  /** The course it adds, as the catalog had it when it was looked up. */
  added?: NewCourse
}

/** What has to be decided on its own, so "accept all" leaves it alone. */
export const needsLook = ({ change, doubt }: ChangeCard) =>
  doubt !== undefined || change.type === 'delete_homework'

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
  /** What was looked up in the catalog for it. */
  looked?: string[]
}

export type ChatProblem = AssistantProblem | 'file' | 'locked'

export interface AssistantState {
  /** The student agreed to what is sent and to whom. Nothing is sent before that. */
  on: boolean
  messages: ChatMessage[]
  busy: boolean
  /** The reply that is being written, as far as it got. */
  writing: string
  /** It is reading the course catalog. */
  looking: boolean
  /** Why the last message got no answer. */
  problem: ChatProblem | null
  /** There are suggestions the student hasn't seen. */
  unread: boolean
  /** How many messages are left today, once that is known. */
  left: number | null
  /** Until when the agent is left alone, because it is stuck. In milliseconds, or 0. */
  restUntil: number
}

export interface AssistantController {
  store: StoreApi<AssistantState>
  /** It answers only students who are connected with Google. */
  needsSignIn: boolean
  /** Takes over what another tab did: turned it off, cleared the chat, said more. */
  syncFromOtherTab: () => void
  /** The student agrees to what the privacy screen says. */
  turnOn: () => void
  /** Also forgets the chat. */
  turnOff: () => void
  clear: () => void
  /** False when nothing was sent. */
  send: (text: string, file?: File, openCourse?: string) => Promise<boolean>
  /** Asks again after a problem. */
  retry: () => Promise<boolean>
  /** One card, or without `cardId` all that need no look of their own. */
  accept: (messageId: string, cardId?: string) => void
  skip: (messageId: string, cardId: string) => void
  /** Says in the chat what Tollab did by itself, without asking the agent. */
  note: (text: string) => void
  /** One card, or without `cardId` all that can still be undone. */
  undo: (messageId: string, cardId?: string) => void
  /** Undo works until the page is closed. */
  canUndo: (cardId: string) => boolean
  markRead: () => void
  /** Gets the agent ready when the chat opens. */
  wake: () => void
  /** Looks at the week once a day. Does nothing when it did today. */
  dailyCheck: () => Promise<void>
}

export interface AssistantControllerOptions {
  session: Session
  storage: StorageLike
  client: AssistantClient
  readFile: (file: File) => Promise<ReadFile>
  /** Loads the course catalog. Without it the agent can't look courses up. */
  openCatalog?: () => Promise<CourseCatalog>
  needsSignIn?: boolean
  onTurnOff?: () => void
  now?: () => Date
}

export const DAILY_CHECK = 'DAILY_CHECK'
/** The message when a file is sent without one. */
export const FILE_ONLY = 'FILE'
/** Told to the agent in the chat after a file, or it would write that it is done. */
const CONFIRMS_FILE =
  'Tollab asks the student to confirm every change that may come from the file above, so write that they need to confirm it, never that it was made.'
const MESSAGES_KEPT = 40
/** How much of the chat goes along with a question. */
const MESSAGES_SENT = 8
/** How often one question can look something up. Every time is another request. */
const LOOKUPS_MAX = 2
/** What was looked up stays known for a few messages, so "add it" needs no second look. */
const LOOKED_MESSAGES = 6
const LOOKED_MAX = 4
/** The agent stays ready for a while. */
const WAKE_EVERY_MS = 5 * 60_000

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
  let cleared = ''
  /** Goes up when the chat is replaced, so that a late answer doesn't land in another one. */
  let chat = 0
  let last: { text: string; file: File | undefined; openCourse: string | undefined } | null = null
  let woken = -Infinity

  const profileId = () => session.profilesStore.getState().activeProfileId

  const saved = (): { on: boolean; restUntil: number; chat: SavedChat; mark: string } => {
    const { on: turnedOn, agreed, restUntil, turnedOff, profiles } = loadAssistant(storage)
    const chat = profiles[profileId()] ?? emptyChat()
    const on = turnedOn && agreed === CONSENT
    return { on, restUntil, chat, mark: [on, turnedOff, chat.cleared].join() }
  }
  /**
   * Whether it was on and which chat it was, as this tab last saw it in storage.
   * Compared with storage and not with the state: a full storage takes nothing in.
   */
  let seen = ''
  const opened = (): AssistantState => {
    const { on, restUntil, chat: mine, mark } = saved()
    checked = mine.checked
    cleared = mine.cleared
    seen = mark
    return {
      on,
      // Written by this app. A future form would be dropped with the key's version.
      messages: mine.messages as ChatMessage[],
      busy: false,
      writing: '',
      looking: false,
      problem: null,
      unread: mine.unread,
      left: null,
      restUntil,
    }
  }

  const store = createStore<AssistantState>(opened)
  const empty = {
    messages: [],
    busy: false,
    writing: '',
    looking: false,
    problem: null,
    unread: false,
  }

  let open = profileId()
  const reopen = () => {
    open = profileId()
    chat += 1
    last = null
    undos.clear()
    store.setState(opened())
  }
  /**
   * Starts over from storage when the chat this tab has is no longer the one there:
   * the assistant was turned off or the chat cleared in another tab. Needed before
   * anything is sent or saved, since a tab may not have heard of it yet.
   */
  const catchUp = (): boolean => {
    if (profileId() === open && saved().mark === seen) return false
    reopen()
    return true
  }

  const save = () => {
    const { on, messages, unread, restUntil } = store.getState()
    const all = loadAssistant(storage)
    const known = new Set(session.profilesStore.getState().profiles.map(({ id }) => id))
    saveAssistant(storage, {
      on,
      agreed: on ? CONSENT : '',
      // Another tab may know of a later time.
      restUntil: Math.max(restUntil, all.restUntil),
      turnedOff: all.turnedOff,
      profiles: {
        ...Object.fromEntries(Object.entries(all.profiles).filter(([id]) => known.has(id))),
        [profileId()]: { messages, checked, unread, cleared },
      },
    })
    seen = saved().mark
  }
  const set = (patch: Partial<AssistantState>) => {
    // What it would change is gone, and saving would bring it back.
    if (catchUp()) return
    store.setState(patch)
    save()
  }

  // Another profile, or another account's data under the same one.
  session.profilesStore.subscribe(catchUp)

  const add = (message: Omit<ChatMessage, 'id'>) => {
    const messages = [...store.getState().messages, { id: newId(), ...message }]
    set({ messages: messages.slice(-MESSAGES_KEPT) })
  }
  const setCard = (messageId: string, cardId: string, patch: Partial<ChangeCard>) =>
    set({
      messages: store.getState().messages.map((message) =>
        message.id === messageId && message.cards
          ? {
              ...message,
              cards: message.cards.map((card) =>
                card.id === cardId ? { ...card, ...patch } : card,
              ),
            }
          : message,
      ),
    })

  const semesterNow = (): Semester | undefined => {
    const { data, currentSemesterId } = session.appStore.getState()
    return data.semesters.find(({ id }) => id === currentSemesterId)
  }

  /** Makes a change in its semester, if it can be made. Another one may be open by now. */
  const make = (
    cardId: string,
    change: AssistantChange,
    semesterId?: string,
    added?: NewCourse,
  ): ChangeOutcome => {
    const semester = semesterId
      ? session.appStore.getState().data.semesters.find(({ id }) => id === semesterId)
      : semesterNow()
    if (!semester) return { ok: false, problem: 'notFound' }
    const outcome = applyChange(semester, change, now(), added)
    if (!outcome.ok) return outcome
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
    return outcome
  }

  let catalog: Promise<CourseCatalog> | null = null
  const openCatalog = (): Promise<CourseCatalog> => {
    catalog ??= options.openCatalog!().catch((error: unknown) => {
      // Tried again at the next question.
      catalog = null
      throw error
    })
    return catalog
  }
  /** Not being able to look is an answer too: the agent then says so. */
  const lookUp = async (semester: Semester, wanted: string[]): Promise<CourseLookup> => {
    try {
      return await (await openCatalog()).lookup(semester, wanted)
    } catch {
      return { facts: { unavailable: true }, numbers: [] }
    }
  }

  /** The agent only recovers when nobody asks it anything, not even to get ready. */
  const restUntil = () => Math.max(store.getState().restUntil, saved().restUntil)
  const isResting = () => now().getTime() < restUntil()

  const ask: AssistantClient['ask'] = async (...question) => {
    if (isResting()) {
      // Another tab may have been the one to find out.
      set({ restUntil: restUntil() })
      throw new AssistantError('resting')
    }
    try {
      return await client.ask(...question)
    } catch (error) {
      if (error instanceof AssistantError) {
        if (error.problem === 'resting') set({ restUntil: now().getTime() + error.restMs })
        if (error.problem === 'limit') set({ left: 0 })
      }
      throw error
    }
  }

  /**
   * Asks, and puts the answer in the chat. What comes from a file or the daily
   * check waits until the student agrees, also when a later message asks for what
   * the file said; otherwise only deleting does.
   */
  const question = async (
    prompt: string,
    kind: 'chat' | 'file' | 'check',
    {
      images = [],
      cut = false,
      openCourse,
    }: { images?: AssistantImage[]; cut?: boolean; openCourse?: string | undefined } = {},
  ): Promise<boolean> => {
    const semester = semesterNow()
    if (!semester) return false
    const started = chat
    // The question itself is the prompt, not part of what came before it.
    const before = store.getState().messages.slice(0, kind === 'check' ? undefined : -1)
    const afterFile = kind === 'chat' && before.some(({ file }) => file !== undefined)
    // Nobody asked for the daily check, and a file alone is about homework and exams.
    const mayLook = !!options.openCatalog && kind !== 'check' && prompt !== FILE_ONLY
    let looked = mayLook
      ? [...before.slice(-LOOKED_MESSAGES)]
          .reverse()
          .flatMap((message) => message.looked ?? [])
          .slice(0, LOOKED_MAX)
      : []
    let found = looked.length > 0 ? await lookUp(semester, looked) : null
    let looks = 0
    const contextNow = () =>
      [
        'SEMESTER',
        JSON.stringify(
          assistantView(
            semester,
            now(),
            session.language.getState().language,
            openCourse,
            mayLook && looks < LOOKUPS_MAX,
          ),
        ),
        ...(found ? ['CATALOG', JSON.stringify(found.facts)] : []),
        'CHAT',
        before.slice(-MESSAGES_SENT).map(chatLine).join('\n') || '(none)',
        ...(afterFile ? [CONFIRMS_FILE] : []),
      ].join('\n')
    const isGone = () => {
      // Another profile or semester is open: the answer is about data that isn't there.
      catchUp()
      return chat !== started || semesterNow()?.id !== semester.id
    }
    if (isGone()) return false

    const showWriting = (text: string) => {
      const writing = replySoFar(text)
      // Not kept with the chat: only a whole answer is.
      if (chat === started && writing !== store.getState().writing) store.setState({ writing })
    }

    // Now and then the model thinks for so long that its answer comes back empty or
    // cut off. Asking once more nearly always helps, so the student needn't.
    let answer: AssistantAnswer | null = null
    for (let attempt = 0; attempt < 2 && !answer; attempt++) {
      const output = await ask(
        { prompt, context: contextNow(), images },
        // Nobody waits for the daily check.
        kind === 'check' ? undefined : showWriting,
      )
      if (isGone()) return false
      answer = readAnswer(output)
      if (answer && answer.lookup.length > 0 && mayLook && looks < LOOKUPS_MAX) {
        looks += 1
        looked = [...new Set([...answer.lookup, ...looked])]
        store.setState({ writing: '', looking: true })
        found = await lookUp(semester, looked)
        if (isGone()) return false
        store.setState({ looking: false })
        // The same question again, now with what was found. It isn't a failed attempt.
        answer = null
        attempt = -1
        continue
      }
      const empty = answer?.reply === '' && answer.changes.length === 0
      if (empty && kind !== 'check') answer = null
    }
    if (!answer) throw new AssistantError('failed')

    const changes =
      prompt === FILE_ONLY && kind === 'file' ? answer.changes.filter(isFromFile) : answer.changes
    let partial = answer.unreadable > 0 || changes.length < answer.changes.length
    // How it would be with all that waits, so that the same thing isn't suggested twice.
    let planned: Semester | null = null
    const books = found && found.numbers.length > 0 ? await openCatalog() : null
    if (isGone()) return false
    /** Only a course that was looked up for this answer: a number alone may be made up. */
    const newCourse = ({ number, group }: { number: string; group: string }) =>
      found?.numbers.includes(canonicalCourseNumber(number))
        ? (books?.newCourse(session.appStore.getState().data, planned ?? semesterNow()!, {
            number,
            group,
          }) ?? undefined)
        : undefined
    const cards = changes.flatMap((change): ChangeCard[] => {
      const id = newId()
      const doubt = dateDoubt(planned ?? semesterNow()!, change, now())
      const look = doubt ? { doubt } : {}
      const added = change.type === 'add_course' ? newCourse(change) : undefined
      const waits =
        kind !== 'chat' ||
        change.type === 'delete_homework' ||
        (afterFile && mayBeFromFile(change, prompt, semester.courses, now()))
      const outcome = waits
        ? applyChange(planned ?? semesterNow()!, change, now(), added)
        : make(id, change, semester.id, added)
      if (!outcome.ok) {
        if (outcome.problem !== 'nothingToChange') partial = true
        return []
      }
      if (waits && (kind !== 'chat' || afterFile)) planned = outcome.semester
      else if (planned) {
        const both = applyChange(planned, change, now(), added)
        if (both.ok) planned = both.semester
      }
      const state = waits ? 'waiting' : 'done'
      return [
        {
          id,
          change,
          effect: outcome.effect,
          state,
          semesterId: semester.id,
          ...look,
          ...(added ? { added } : {}),
        },
      ]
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
      ...(looks > 0 ? { looked } : {}),
    })
    if (kind === 'check') set({ unread: true })
    return true
  }

  /** Sends what the student wrote, which is already in the chat. */
  const answerTo = async ({ text, file, openCourse }: NonNullable<typeof last>) => {
    const started = chat
    set({ busy: true, writing: '', problem: null })
    let problem: ChatProblem | null = null
    try {
      const read = file
        ? await readFile(file).catch((error: unknown) => {
            problem = error instanceof LockedFileError ? 'locked' : 'file'
            return null
          })
        : { images: [], cut: false }
      // Turned off or cleared while the file was being read: nothing is sent.
      catchUp()
      if (chat !== started) return true
      if (
        read &&
        !(await question(text || FILE_ONLY, file ? 'file' : 'chat', { ...read, openCourse }))
      )
        problem = 'failed'
    } catch (error) {
      problem = error instanceof AssistantError ? error.problem : 'failed'
    }
    if (chat !== started) return true
    set({ busy: false, writing: '', looking: false, problem })
    return true
  }

  return {
    store,
    needsSignIn: options.needsSignIn ?? false,
    syncFromOtherTab() {
      if (catchUp()) return
      const { busy, messages } = store.getState()
      // An answer is on its way: it goes under what this tab has.
      if (busy) return
      const { restUntil, chat: mine } = saved()
      checked = mine.checked
      const theirs = mine.messages as ChatMessage[]
      // Only its own question can be asked again here.
      if (theirs.at(-1)?.id !== messages.at(-1)?.id) last = null
      store.setState({ messages: theirs, unread: mine.unread, restUntil })
    },
    turnOn() {
      catchUp()
      set({ on: true })
    },
    turnOff() {
      chat += 1
      last = null
      undos.clear()
      checked = ''
      cleared = ''
      saveAssistant(storage, {
        on: false,
        agreed: '',
        restUntil: restUntil(),
        turnedOff: newId(),
        profiles: {},
      })
      store.setState({ on: false, ...empty })
      seen = saved().mark
      options.onTurnOff?.()
    },
    clear() {
      catchUp()
      chat += 1
      last = null
      undos.clear()
      cleared = newId()
      store.setState(empty)
      save()
    },

    async send(text, file, openCourse) {
      catchUp()
      const { on, busy } = store.getState()
      const said = text.trim()
      if (!on || busy || (!said && !file) || !semesterNow()) return false
      add({ from: 'student', text: said, ...(file ? { file: file.name } : {}) })
      last = { text: said, file, openCourse }
      return answerTo(last)
    },
    async retry() {
      catchUp()
      const { on, busy, messages } = store.getState()
      if (!on || busy || !last || messages.at(-1)?.from !== 'student') return false
      return answerTo(last)
    },

    accept(messageId, cardId) {
      catchUp()
      const cards = store.getState().messages.find(({ id }) => id === messageId)?.cards ?? []
      for (const card of cards) {
        if (card.state !== 'waiting') continue
        if (cardId === undefined ? needsLook(card) : card.id !== cardId) continue
        // What was accepted before it may have changed what it does.
        const outcome = make(card.id, card.change, card.semesterId, card.added)
        setCard(
          messageId,
          card.id,
          outcome.ok ? { state: 'done', effect: outcome.effect } : { state: 'impossible' },
        )
      }
    },
    note: (text) => {
      if (catchUp() || !store.getState().on) return
      add({ from: 'assistant', text })
    },
    skip: (messageId, cardId) => setCard(messageId, cardId, { state: 'skipped' }),
    undo(messageId, cardId) {
      catchUp()
      const cards = store.getState().messages.find(({ id }) => id === messageId)?.cards ?? []
      // The last one first, since each may build on the ones before it.
      for (const { id } of [...cards].reverse()) {
        if (cardId !== undefined && id !== cardId) continue
        const undo = undos.get(id)
        if (!undo) continue
        undos.delete(id)
        // It stays when the student has edited it since: that edit isn't thrown away.
        setCard(messageId, id, { state: undo() ? 'undone' : 'impossible' })
      }
    },
    canUndo: (cardId) => undos.has(cardId),
    markRead() {
      if (store.getState().unread) set({ unread: false })
    },
    wake() {
      catchUp()
      const time = now().getTime()
      if (!store.getState().on || isResting() || time - woken < WAKE_EVERY_MS) return
      woken = time
      void client.wake()
    },

    async dailyCheck() {
      catchUp()
      const { on, busy, problem } = store.getState()
      const semester = semesterNow()
      if (!on || busy || !semester || semester.courses.length === 0 || isResting()) return
      if (semesterPhase(semester, now()) === 'over') return
      const today = formatYmd(now())
      // Read again: another tab may have done it.
      if (saved().chat.checked === today) return
      const before = checked
      const started = chat
      checked = today
      // A new day has new messages.
      const usedUp = problem === 'limit' || problem === 'siteLimit'
      set({ busy: true, left: null, ...(usedUp ? { problem: null } : {}) })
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
