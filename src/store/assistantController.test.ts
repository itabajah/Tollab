import { semesterSchema } from '@/domain/model'
import { AssistantError, type AssistantQuestion } from '@/services/assistant/client'
import { LockedFileError } from '@/services/assistant/readFile'
import { forgetOwner } from '@/services/storage/accounts'
import { STORAGE_KEYS } from '@/services/storage/keys'
import { createMemoryStorage } from '@/services/storage/localStore'
import { createAssistantController, DAILY_CHECK } from './assistantController'
import { createSession } from './session'

const semester = semesterSchema.parse({
  id: 's',
  name: 'Winter',
  startDate: '2026-10-25',
  endDate: '2027-01-28',
  courses: [
    {
      id: 'algo',
      name: 'Algorithms',
      color: '#123456',
      grade: '93',
      homework: [{ id: 'h1', title: 'HW 1', dueDate: '2026-12-21' }],
    },
  ],
})

function setup() {
  let now = new Date(2026, 11, 23, 18, 0)
  const storage = createMemoryStorage()
  const session = createSession({ storage, now: () => now })
  const { data, setData, selectSemester } = session.appStore.getState()
  setData({ ...data, semesters: [semester] })
  selectSemester('s')
  const ask = vi.fn<(question: AssistantQuestion) => Promise<unknown>>()
  const readFile = vi.fn(async () => ({
    images: [{ mimeType: 'image/jpeg', data: 'AA' }],
    cut: false,
  }))
  const open = () =>
    createAssistantController({ session, storage, client: { ask }, readFile, now: () => now })
  const assistant = open()
  assistant.turnOn()
  return {
    storage,
    session,
    ask,
    readFile,
    assistant,
    open,
    state: () => assistant.store.getState(),
    lastMessage: () => assistant.store.getState().messages.at(-1)!,
    homework: () =>
      session.appStore.getState().data.semesters[0]!.courses[0]!.homework.map(({ title }) => title),
    setNow: (next: Date) => (now = next),
  }
}

const add = { type: 'add_homework', course: 'algo', title: 'HW 2', due_date: '2026-12-27' }
const remove = { type: 'delete_homework', homework: 'h1' }

describe('the assistant', () => {
  it('sends nothing until it is turned on', async () => {
    const { assistant, ask, open } = setup()
    assistant.turnOff()
    expect(await assistant.send('Hi')).toBe(false)
    await assistant.dailyCheck()
    expect(ask).not.toHaveBeenCalled()
    expect(open().store.getState().on).toBe(false)
  })

  it('makes a change right away, and takes it back', async () => {
    const { assistant, ask, homework, lastMessage } = setup()
    ask.mockResolvedValue({ reply: 'Added', changes: [add] })
    await assistant.send('HW 2 is due Sunday')
    expect(homework()).toEqual(['HW 1', 'HW 2'])
    const card = lastMessage().cards![0]!
    expect(card.state).toBe('done')
    assistant.undo(lastMessage().id, card.id)
    expect(homework()).toEqual(['HW 1'])
    expect(lastMessage().cards![0]!.state).toBe('undone')
    expect(assistant.canUndo(card.id)).toBe(false)
  })

  it('sends the semester without grades, and what was said before', async () => {
    const { assistant, ask } = setup()
    ask.mockResolvedValue({ reply: 'Added', changes: [add] })
    await assistant.send('first')
    await assistant.send('second')
    const { prompt, context } = ask.mock.calls[1]![0]
    expect(prompt).toBe('second')
    expect(context).toContain('Student: first')
    expect(context).toContain('change done: {"type":"add_homework"')
    expect(context).not.toContain('Student: second')
    expect(context).not.toContain('93')
  })

  it('asks before it deletes', async () => {
    const { assistant, ask, homework, lastMessage } = setup()
    ask.mockResolvedValue({ reply: 'Delete it?', changes: [remove] })
    await assistant.send('delete HW 1')
    expect(homework()).toEqual(['HW 1'])
    assistant.accept(lastMessage().id, lastMessage().cards![0]!.id)
    expect(homework()).toEqual([])
  })

  it('adds nothing from a file until the student agrees', async () => {
    const { assistant, ask, homework, lastMessage, readFile } = setup()
    ask.mockResolvedValue({
      reply: 'Found these',
      changes: [add, { ...add, title: 'HW 3' }],
      choices: ['Yes'],
    })
    await assistant.send('', new File(['x'], 'syllabus.pdf'))
    expect(readFile).toHaveBeenCalled()
    expect(ask.mock.calls[0]![0]).toMatchObject({ prompt: 'FILE', images: [{ data: 'AA' }] })
    expect(homework()).toEqual(['HW 1'])
    expect(lastMessage().choices).toBeUndefined()
    assistant.skip(lastMessage().id, lastMessage().cards![0]!.id)
    assistant.accept(lastMessage().id)
    expect(homework()).toEqual(['HW 1', 'HW 3'])
    expect(lastMessage().cards!.map(({ state }) => state)).toEqual(['skipped', 'done'])
  })

  it('says when a waiting change is no longer possible', async () => {
    const { assistant, ask, lastMessage, session } = setup()
    ask.mockResolvedValue({ reply: 'Delete it?', changes: [remove] })
    await assistant.send('delete HW 1')
    const { data, setData } = session.appStore.getState()
    setData({
      ...data,
      semesters: [{ ...semester, courses: [{ ...semester.courses[0]!, homework: [] }] }],
    })
    assistant.accept(lastMessage().id)
    expect(lastMessage().cards![0]!.state).toBe('impossible')
  })

  it('says why there is no answer, and asks again', async () => {
    const { assistant, ask, state, readFile } = setup()
    ask.mockRejectedValueOnce(new AssistantError('offline'))
    await assistant.send('Hi')
    expect(state()).toMatchObject({ busy: false, problem: 'offline' })
    ask.mockResolvedValue({ reply: 'Hello' })
    await assistant.retry()
    expect(state()).toMatchObject({ problem: null })
    expect(state().messages.map(({ text }) => text)).toEqual(['Hi', 'Hello'])
    ask.mockResolvedValue('nonsense')
    await assistant.send('And now?')
    expect(state().problem).toBe('failed')
    readFile.mockRejectedValue(new Error('broken'))
    await assistant.send('', new File(['x'], 'a.pdf'))
    expect(state().problem).toBe('file')
    readFile.mockRejectedValue(new LockedFileError())
    await assistant.send('', new File(['x'], 'a.pdf'))
    expect(state().problem).toBe('locked')
  })

  it('asks once more by itself when an answer comes back empty', async () => {
    const { assistant, ask, state, readFile } = setup()
    ask.mockResolvedValueOnce('').mockResolvedValueOnce({ reply: 'Found these', changes: [add] })
    await assistant.send('', new File(['x'], 'syllabus.pdf'))
    expect(ask).toHaveBeenCalledTimes(2)
    expect(ask.mock.calls[1]![0]).toEqual(ask.mock.calls[0]![0])
    expect(readFile).toHaveBeenCalledTimes(1)
    expect(state()).toMatchObject({ problem: null, busy: false })
    expect(state().messages.at(-1)!.text).toBe('Found these')

    ask.mockResolvedValue({ reply: '', changes: [] })
    await assistant.send('Hi')
    expect(ask).toHaveBeenCalledTimes(4)
    expect(state().problem).toBe('failed')
  })

  it('marks an answer with changes it can’t use', async () => {
    const { assistant, ask, lastMessage } = setup()
    ask.mockResolvedValue({ reply: 'Done', changes: [{ ...remove, homework: 'x' }, { type: 'y' }] })
    await assistant.send('Hi')
    expect(lastMessage()).toMatchObject({ partial: true })
    expect(lastMessage().cards).toBeUndefined()
  })

  it('drops an answer that comes after another profile was opened', async () => {
    const { assistant, ask, state, session } = setup()
    let finish = (_: unknown) => {}
    ask.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const sent = assistant.send('Hi')
    session.createProfile('Other')
    finish({ reply: 'Added', changes: [add] })
    await sent
    expect(state()).toMatchObject({ on: true, busy: false, messages: [], problem: null })
    expect(session.appStore.getState().data.semesters).toEqual([])
  })

  it('keeps the chat on this device, and forgets it with the account', async () => {
    const { assistant, ask, open, storage } = setup()
    ask.mockResolvedValue({ reply: 'Hello' })
    await assistant.send('Hi')
    expect(open().store.getState().messages).toHaveLength(2)
    storage.setItem(STORAGE_KEYS.SYNC_OWNER, 'me')
    forgetOwner(storage)
    expect(open().store.getState()).toMatchObject({ on: false, messages: [] })
  })
})

describe('the daily check', () => {
  it('only suggests, once a day', async () => {
    const { assistant, ask, homework, state, lastMessage, setNow } = setup()
    ask.mockResolvedValue({ reply: 'Busy week', changes: [add] })
    await assistant.dailyCheck()
    await assistant.dailyCheck()
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask.mock.calls[0]![0].prompt).toBe(DAILY_CHECK)
    expect(homework()).toEqual(['HW 1'])
    expect(lastMessage()).toMatchObject({ check: true, cards: [{ state: 'waiting' }] })
    expect(state().unread).toBe(true)
    assistant.markRead()
    expect(state().unread).toBe(false)
    setNow(new Date(2026, 11, 24, 9, 0))
    await assistant.dailyCheck()
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('is silent when all is well', async () => {
    const { assistant, ask, state } = setup()
    ask.mockResolvedValue({ reply: '', changes: [] })
    await assistant.dailyCheck()
    expect(state()).toMatchObject({ messages: [], unread: false, problem: null, busy: false })
  })

  it('tries again later when there was no connection', async () => {
    const { assistant, ask, state } = setup()
    ask.mockRejectedValueOnce(new AssistantError('offline'))
    await assistant.dailyCheck()
    expect(state()).toMatchObject({ problem: null, busy: false })
    ask.mockResolvedValue({ reply: 'Busy week' })
    await assistant.dailyCheck()
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('leaves a semester that is over alone', async () => {
    const { assistant, ask, setNow } = setup()
    setNow(new Date(2027, 7, 1))
    await assistant.dailyCheck()
    expect(ask).not.toHaveBeenCalled()
  })
})
