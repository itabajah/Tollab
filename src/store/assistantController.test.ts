import { semesterSchema } from '@/domain/model'
import { AssistantError, type AssistantClient } from '@/services/assistant/client'
import type { CourseCatalog } from '@/services/assistant/courseCatalog'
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
  const ask = vi.fn<AssistantClient['ask']>()
  const wake = vi.fn(async () => {})
  const readFile = vi.fn(async () => ({
    images: [{ mimeType: 'image/jpeg', data: 'AA' }],
    cut: false,
  }))
  const onTurnOff = vi.fn()
  const lookup = vi.fn<CourseCatalog['lookup']>(async (_, wanted) => ({
    facts: { looked_up: wanted },
    numbers: ['02340123'],
  }))
  const newCourse = vi.fn<CourseCatalog['newCourse']>((_, __, { number }) => ({
    course: { ...semester.courses[0]!, id: 'os', name: 'Systems', number, homework: [] },
    someStudents: false,
  }))
  const openCatalog = vi.fn(async (): Promise<CourseCatalog> => ({ lookup, newCourse }))
  const open = () =>
    createAssistantController({
      session,
      storage,
      client: { ask, wake },
      readFile,
      onTurnOff,
      openCatalog,
      now: () => now,
    })
  const assistant = open()
  assistant.turnOn()
  return {
    storage,
    session,
    ask,
    wake,
    readFile,
    onTurnOff,
    openCatalog,
    lookup,
    newCourse,
    courses: () => session.appStore.getState().data.semesters[0]!.courses.map(({ name }) => name),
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
  it('takes back the pass for its gate when it is turned off, and only then', () => {
    const { assistant, onTurnOff } = setup()
    assistant.clear()
    expect(onTurnOff).not.toHaveBeenCalled()
    assistant.turnOff()
    expect(onTurnOff).toHaveBeenCalledTimes(1)
  })

  it('sends nothing until it is turned on', async () => {
    const { assistant, ask, open } = setup()
    assistant.turnOff()
    expect(await assistant.send('Hi')).toBe(false)
    await assistant.dailyCheck()
    expect(ask).not.toHaveBeenCalled()
    expect(open().store.getState().on).toBe(false)
  })

  it('makes a suggestion in the semester it was made for, whichever is open', async () => {
    const { assistant, ask, session, lastMessage } = setup()
    ask.mockResolvedValue({
      reply: 'Free Friday?',
      changes: [
        { type: 'day_off', date: '2026-12-25' },
        { type: 'weekday_hours', weekday: 0, hours: 5 },
      ],
    })
    await assistant.dailyCheck()
    session.appStore.getState().addSemester('Spring')
    assistant.accept(lastMessage().id)

    const [spring, winter] = ['Spring', 'Winter'].map(
      (name) => session.appStore.getState().data.semesters.find((s) => s.name === name)!.studyPlan,
    )
    expect(winter).toMatchObject({ daysOff: ['2026-12-25'] })
    expect(winter!.hoursByWeekday[0]).toBe(5)
    expect(spring!.daysOff).toEqual([])
    expect(spring!.hoursByWeekday[0]).not.toBe(5)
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

  it('keeps homework that was edited after it was added', async () => {
    const { assistant, session, ask, homework, lastMessage } = setup()
    ask.mockResolvedValue({ reply: 'Added', changes: [add] })
    await assistant.send('HW 2 is due Sunday')
    const { updateCourse } = session.appStore.getState()
    updateCourse('algo', (draft) => {
      draft.homework[1]!.notes = 'my own notes'
    })
    assistant.undo(lastMessage().id)
    expect(homework()).toEqual(['HW 1', 'HW 2'])
    expect(lastMessage().cards![0]!.state).toBe('impossible')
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
    assistant.accept(lastMessage().id, lastMessage().cards![0]!.id)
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

describe('answers and their changes', () => {
  it('shows the reply while it is written, and changes nothing until it is whole', async () => {
    const { assistant, ask, homework, state } = setup()
    const answer = JSON.stringify({ reply: 'Added it.', changes: [add] })
    ask.mockImplementation(async (_, onText) => {
      onText?.(answer.slice(0, 15))
      expect(state().writing).toBe('Added')
      onText?.(answer)
      expect(state().writing).toBe('Added it.')
      expect(homework()).toEqual(['HW 1'])
      return answer
    })
    await assistant.send('HW 2 is due Sunday')
    expect(homework()).toEqual(['HW 1', 'HW 2'])
    expect(state().writing).toBe('')
  })

  it('takes back all changes of a message at once', async () => {
    const { assistant, ask, homework, lastMessage } = setup()
    const renamed = { type: 'edit_homework', homework: 'h1', title: 'Sheet 1' }
    ask.mockResolvedValue({ reply: 'Done', changes: [add, renamed] })
    await assistant.send('two things')
    expect(homework()).toEqual(['Sheet 1', 'HW 2'])
    assistant.undo(lastMessage().id)
    expect(homework()).toEqual(['HW 1'])
    expect(lastMessage().cards!.map(({ state }) => state)).toEqual(['undone', 'undone'])
  })

  it('leaves odd dates and deleting out of "accept all"', async () => {
    const { assistant, ask, homework, lastMessage } = setup()
    const file = new File([''], 'syllabus.pdf')
    const odd = { ...add, title: 'HW 3', due_date: '2026-12-28', written_day: 'Tuesday' }
    ask.mockResolvedValue({ reply: 'Found', changes: [add, odd, remove] })
    await assistant.send('Add these and delete HW 1', file)
    assistant.accept(lastMessage().id)
    expect(homework()).toEqual(['HW 1', 'HW 2'])
    const [, doubtful, deleting] = lastMessage().cards!
    expect(doubtful).toMatchObject({ state: 'waiting', doubt: 'weekday' })
    expect(deleting!.state).toBe('waiting')
    assistant.accept(lastMessage().id, doubtful!.id)
    expect(homework()).toEqual(['HW 1', 'HW 2', 'HW 3'])
  })

  it('still asks when a later message wants what the file said', async () => {
    const { assistant, ask, homework, lastMessage } = setup()
    const due = (title: string, due_date: string, more = {}) => ({
      ...add,
      title,
      due_date,
      ...more,
    })
    ask.mockResolvedValue({ reply: 'What should I add?', changes: [] })
    await assistant.send('Look at this', new File([''], 'syllabus.pdf'))

    ask.mockResolvedValue({
      reply: 'Here they are',
      changes: [
        due('HW 2', '2026-12-29'),
        { type: 'exam_date', course: 'algo', exam: 'A', date: '2027-02-10' },
        { type: 'min_exam', course: 'algo', grade: 55 },
        { type: 'day_off', date: '2027-01-01' },
        { type: 'finish_homework', homework: 'h1' },
      ],
    })
    await assistant.send('Yes, add them, and I finished HW 1')
    expect(lastMessage().cards!.map(({ state }) => state)).toEqual([
      'waiting',
      'waiting',
      'waiting',
      'waiting',
      'done',
    ])
    expect(homework()).toEqual(['HW 1'])
    const sent = (n: number) => ask.mock.calls[n]![0].context
    expect(sent(0)).not.toContain('confirm')
    expect(sent(1)).toContain('need to confirm')

    // What the student writes is done at once, but only with their own day and time.
    ask.mockResolvedValue({
      reply: 'Added',
      changes: [
        due('HW 3', '2026-12-27'),
        due('HW 4', '2026-12-27', { due_time: '23:59' }),
        due('HW 5', '2026-12-28'),
      ],
    })
    await assistant.send('HW 3, 4 and 5 are due on Sunday')
    expect(homework()).toEqual(['HW 1', 'HW 3'])
    assistant.accept(lastMessage().id)
    expect(homework()).toEqual(['HW 1', 'HW 3', 'HW 4', 'HW 5'])

    assistant.clear()
    ask.mockResolvedValue({ reply: 'Added', changes: [due('HW 6', '2026-12-30')] })
    await assistant.send('add HW 6')
    expect(homework()).toContain('HW 6')
  })

  it('does only what a syllabus holds when a file comes without a message', async () => {
    const { assistant, ask, lastMessage } = setup()
    const hours = { type: 'weekday_hours', weekday: 1, hours: 0 }
    ask.mockResolvedValue({ reply: 'Found', changes: [remove, hours, add, add] })
    await assistant.send('', new File([''], 'syllabus.pdf'))
    // The same homework listed twice is one.
    expect(lastMessage().cards!.map(({ change }) => change.type)).toEqual(['add_homework'])
    expect(lastMessage().partial).toBe(true)
  })

  it('gets the agent ready, but not again and again', () => {
    const { assistant, wake, setNow } = setup()
    assistant.wake()
    assistant.wake()
    expect(wake).toHaveBeenCalledTimes(1)
    setNow(new Date(2026, 11, 23, 18, 6))
    assistant.wake()
    expect(wake).toHaveBeenCalledTimes(2)
    assistant.turnOff()
    setNow(new Date(2026, 11, 23, 19, 0))
    assistant.wake()
    expect(wake).toHaveBeenCalledTimes(2)
  })

  it('leaves a stuck agent alone until it had its rest, also after a reload', async () => {
    const { assistant, ask, wake, open, setNow, state } = setup()
    ask.mockRejectedValue(new AssistantError('resting', 21 * 60_000))
    await assistant.send('Hi')
    expect(ask).toHaveBeenCalledTimes(1)
    const until = new Date(2026, 11, 23, 18, 21).getTime()
    expect(state()).toMatchObject({ problem: 'resting', restUntil: until })
    setNow(new Date(2026, 11, 23, 18, 20))
    const later = open()
    for (const each of [assistant, later]) {
      await each.retry()
      await each.dailyCheck()
      each.wake()
    }
    await later.send('Hi again')
    expect(later.store.getState()).toMatchObject({ problem: 'resting', restUntil: until })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(wake).not.toHaveBeenCalled()
    setNow(new Date(2026, 11, 23, 18, 22))
    ask.mockResolvedValue({ reply: 'Hello' })
    await assistant.retry()
    expect(state()).toMatchObject({ problem: null })
    expect(state().messages.at(-1)!.text).toBe('Hello')
  })

  it('tells another tab of the rest too', async () => {
    const { assistant, ask, open } = setup()
    const other = open()
    ask.mockRejectedValue(new AssistantError('resting', 60_000))
    await assistant.send('Hi')
    await other.send('Hi')
    expect(ask).toHaveBeenCalledTimes(1)
    expect(other.store.getState().restUntil).toBe(assistant.store.getState().restUntil)
  })

  it('knows that nothing is left once the day is used up', async () => {
    const { assistant, ask, state, setNow } = setup()
    ask.mockRejectedValue(new AssistantError('limit'))
    await assistant.send('Hi')
    expect(ask).toHaveBeenCalledTimes(1)
    expect(state()).toMatchObject({ problem: 'limit', left: 0 })
    ask.mockResolvedValue({ reply: '' })
    setNow(new Date(2026, 11, 24, 8, 0))
    await assistant.dailyCheck()
    expect(state()).toMatchObject({ problem: null, left: null })
  })

  it('asks for a new yes when what was agreed to has changed, and keeps the chat', async () => {
    const { assistant, ask, storage, open } = setup()
    ask.mockResolvedValue({ reply: 'Hello' })
    await assistant.send('Hi')
    const saved = JSON.parse(storage.getItem(STORAGE_KEYS.ASSISTANT)!)
    storage.setItem(STORAGE_KEYS.ASSISTANT, JSON.stringify({ ...saved, agreed: 'Other/1' }))
    const later = open()
    expect(later.store.getState().on).toBe(false)
    later.wake()
    await later.dailyCheck()
    expect(ask).toHaveBeenCalledTimes(1)
    later.turnOn()
    expect(later.store.getState()).toMatchObject({ on: true })
    expect(later.store.getState().messages).toHaveLength(2)
    expect(open().store.getState().on).toBe(true)
  })
})

describe('two tabs', () => {
  function twoTabs() {
    const app = setup()
    app.ask.mockResolvedValue({ reply: 'Hello', changes: [add] })
    const kept = () => app.storage.getItem(STORAGE_KEYS.ASSISTANT)!
    return { ...app, kept }
  }

  // With and without the other tab having heard of it: a frozen one hasn't.
  it.each([true, false])('turns off in both (told: %s)', async (told) => {
    const { assistant, ask, wake, open, kept } = twoTabs()
    await assistant.send('a secret')
    const other = open()
    assistant.turnOff()
    if (told) {
      other.syncFromOtherTab()
      expect(other.store.getState()).toMatchObject({ on: false, messages: [] })
    }
    expect(await other.send('more')).toBe(false)
    expect(await other.retry()).toBe(false)
    other.wake()
    await other.dailyCheck()
    other.markRead()
    expect(other.store.getState()).toMatchObject({ on: false, messages: [] })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(wake).not.toHaveBeenCalled()
    expect(JSON.parse(kept()).on).toBe(false)
    expect(kept()).not.toContain('a secret')
  })

  it.each([true, false])('clears the chat in both (told: %s)', async (told) => {
    const { assistant, open, kept, ask } = twoTabs()
    await assistant.send('a secret')
    const other = open()
    assistant.clear()
    if (told) other.syncFromOtherTab()
    await other.send('more')
    expect(kept()).not.toContain('a secret')
    expect(ask.mock.lastCall![0].context).not.toContain('a secret')
    expect(other.store.getState().messages.map(({ text }) => text)).toEqual(['more', 'Hello'])
  })

  it('notices that it was turned off and on again in between', async () => {
    const { assistant, open, kept } = twoTabs()
    await assistant.send('a secret')
    const other = open()
    assistant.turnOff()
    assistant.turnOn()
    await other.send('more')
    expect(kept()).not.toContain('a secret')
  })

  it('drops an answer that comes after another tab turned it off', async () => {
    const { assistant, ask, open, homework, kept } = twoTabs()
    let answer: (output: unknown) => void = () => {}
    ask.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const asked = assistant.send('a secret')
    open().turnOff()
    answer({ reply: 'Hello', changes: [add] })
    await asked
    expect(homework()).toEqual(['HW 1'])
    expect(assistant.store.getState()).toMatchObject({ on: false, busy: false, messages: [] })
    expect(kept()).not.toContain('a secret')
  })

  it.each(['this tab', 'another tab'])(
    'doesn’t send a file that was still being read when %s turned it off',
    async (where) => {
      const { assistant, ask, open, readFile } = twoTabs()
      let read: () => void = () => {}
      readFile.mockReturnValue(
        new Promise((resolve) => (read = () => resolve({ images: [], cut: false }))),
      )
      const sent = assistant.send('', new File([''], 'syllabus.pdf'))
      ;(where === 'this tab' ? assistant : open()).turnOff()
      read()
      await sent
      expect(ask).not.toHaveBeenCalled()
      expect(assistant.store.getState()).toMatchObject({ on: false, busy: false })
    },
  )

  it('shows what was said in the other tab, and turns on there too', async () => {
    const { assistant, open } = twoTabs()
    assistant.turnOff()
    const other = open()
    assistant.turnOn()
    other.syncFromOtherTab()
    expect(other.store.getState().on).toBe(true)
    await assistant.send('Hi')
    other.syncFromOtherTab()
    expect(other.store.getState().messages).toEqual(assistant.store.getState().messages)
    await other.send('And?')
    assistant.syncFromOtherTab()
    expect(assistant.store.getState().messages).toHaveLength(4)
  })

  it('works for as long as the page is open when the storage takes nothing in', async () => {
    const { assistant, ask, storage, state } = twoTabs()
    assistant.turnOff()
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('x', 'QuotaExceededError')
    })
    assistant.turnOn()
    await assistant.send('Hi')
    await assistant.send('Hi again')
    expect(ask).toHaveBeenCalledTimes(2)
    expect(state()).toMatchObject({ on: true, problem: null })
    expect(state().messages).toHaveLength(4)
  })
})

describe('looking in the course catalog', () => {
  const wants = (...lookup: string[]) => ({ reply: '', lookup })
  const addSystems = { type: 'add_course', number: '02340123', group: '' }
  const contexts = (ask: ReturnType<typeof setup>['ask']) =>
    ask.mock.calls.map(([{ context }]) => context)

  it('asks the same again with what it found, and shows one answer', async () => {
    const { assistant, ask, lookup, state } = setup()
    ask.mockResolvedValueOnce(wants('מערכות הפעלה'))
    ask.mockResolvedValueOnce({ reply: 'It needs two courses.' })
    await assistant.send('What does Systems need?')

    expect(ask.mock.calls.map(([{ prompt }]) => prompt)).toEqual([
      'What does Systems need?',
      'What does Systems need?',
    ])
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining({ id: 's' }), ['מערכות הפעלה'])
    const [first, second] = contexts(ask)
    expect(first).toContain('"can_look_up_courses":true')
    expect(first).not.toContain('CATALOG')
    expect(second).toContain('CATALOG\n{"looked_up":["מערכות הפעלה"]}')
    expect(state().messages.map(({ text }) => text)).toEqual([
      'What does Systems need?',
      'It needs two courses.',
    ])
    expect(state()).toMatchObject({ busy: false, looking: false, problem: null })
  })

  it('stops looking after two times', async () => {
    const { assistant, ask, lookup, state } = setup()
    ask.mockImplementation(async () => wants(`course ${ask.mock.calls.length}`))
    await assistant.send('Hi')
    expect(lookup).toHaveBeenCalledTimes(2)
    expect(contexts(ask)[2]).not.toContain('can_look_up_courses')
    expect(state().problem).toBe('failed')
    // Two that looked, and two attempts at an answer.
    expect(ask).toHaveBeenCalledTimes(4)
  })

  it('still knows the course in the next message, and adds it with undo', async () => {
    const { assistant, ask, courses, lastMessage } = setup()
    ask.mockResolvedValueOnce(wants('Systems')).mockResolvedValueOnce({ reply: 'Here it is.' })
    await assistant.send('Tell me about Systems')
    ask.mockResolvedValueOnce({ reply: 'Added.', changes: [addSystems] })
    await assistant.send('Add it')
    expect(ask).toHaveBeenCalledTimes(3)
    expect(contexts(ask)[2]).toContain('CATALOG')
    expect(courses()).toEqual(['Algorithms', 'Systems'])
    assistant.undo(lastMessage().id)
    expect(courses()).toEqual(['Algorithms'])
  })

  it('adds no course that wasn’t looked up', async () => {
    const { assistant, ask, courses, newCourse, lastMessage } = setup()
    ask.mockResolvedValue({ reply: 'Added.', changes: [addSystems] })
    await assistant.send('Add Systems')
    expect(lastMessage()).toMatchObject({ partial: true })
    ask.mockResolvedValueOnce(wants('x')).mockResolvedValueOnce({
      reply: 'Added.',
      changes: [{ ...addSystems, number: '09999999' }],
    })
    await assistant.send('Add another')
    expect(newCourse).not.toHaveBeenCalled()
    expect(courses()).toEqual(['Algorithms'])
  })

  it('waits for the student after a file, and adds it after a reload too', async () => {
    const { assistant, ask, courses, lastMessage, open } = setup()
    ask.mockResolvedValueOnce(wants('Systems'))
    ask.mockResolvedValueOnce({ reply: 'Is this it?', changes: [addSystems] })
    await assistant.send('Add this course', new File([], 'a.pdf'))
    expect(lastMessage().cards![0]!.state).toBe('waiting')
    expect(courses()).toEqual(['Algorithms'])

    const again = open()
    again.accept(again.store.getState().messages.at(-1)!.id)
    expect(courses()).toEqual(['Algorithms', 'Systems'])
  })

  it('answers without the catalog when it can’t be loaded', async () => {
    const { assistant, ask, openCatalog, state } = setup()
    openCatalog.mockRejectedValueOnce(new Error('offline'))
    ask.mockResolvedValueOnce(wants('x')).mockResolvedValueOnce({ reply: 'I can’t read it now.' })
    await assistant.send('Hi')
    expect(contexts(ask)[1]).toContain('CATALOG\n{"unavailable":true}')
    expect(state().problem).toBeNull()
  })

  it('drops the answer when the chat is cleared while it looks', async () => {
    const { assistant, ask, lookup, state } = setup()
    ask.mockResolvedValue(wants('x'))
    lookup.mockImplementation(async () => {
      assistant.clear()
      return { facts: {}, numbers: [] }
    })
    await assistant.send('Hi')
    expect(ask).toHaveBeenCalledTimes(1)
    expect(state()).toMatchObject({ messages: [], looking: false })
  })

  it('offers it neither to the daily check nor to a file alone', async () => {
    const { assistant, ask } = setup()
    ask.mockResolvedValue({ reply: 'Hello' })
    await assistant.dailyCheck()
    await assistant.send('', new File([], 'a.pdf'))
    for (const context of contexts(ask)) expect(context).not.toContain('can_look_up_courses')
  })
})

it('notes what Tollab did itself, and tells the agent nothing of a file', async () => {
  const { assistant, ask, state } = setup()
  assistant.note('From Moodle: added 3')
  ask.mockResolvedValue({ reply: 'Hello', changes: [add] })
  await assistant.send('HW 2 is due Sunday')
  expect(ask.mock.calls[0]![0].context).toContain('You: From Moodle: added 3')
  expect(state().messages.at(-1)!.cards![0]!.state).toBe('done')
  assistant.turnOff()
  assistant.note('late')
  expect(state().messages).toEqual([])
})
