import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { AGENT_HOST, GATE_HOST, MODEL_COMPANY } from '@/lib/assistantCompanies'
import { AssistantError, type AssistantClient } from '@/services/assistant/client'
import type { AuthService } from '@/services/firebase/auth'
import type { Language } from '@/lib/i18n/languages'
import { renderApp } from '../../../tests/renderApp'

const add = { type: 'add_homework', course: 'algebra', title: 'Sheet 1', due_date: '2026-12-27' }

function setup(language: Language = 'en', wide = true) {
  const ask = vi.fn<AssistantClient['ask']>()
  ask.mockResolvedValue({ reply: '' }) // the daily check finds nothing
  const app = renderApp({ ask, address: '#/assistant', wide, language })
  return { ...app, ask, assistant: app.assistant! }
}

async function started(language?: Language) {
  const app = setup(language)
  await app.user.click(screen.getByRole('button', { name: 'Agree and turn on' }))
  await waitFor(() => expect(app.assistant.store.getState().busy).toBe(false))
  const say = async (text: string) => {
    await app.user.type(screen.getByRole('textbox'), `${text}{Enter}`)
    await waitFor(() => expect(app.assistant.store.getState().busy).toBe(false))
  }
  return { ...app, say }
}

describe('what the student agrees to', () => {
  it.each(['en', 'he', 'ar'] as const)(
    'names the companies and their policies in %s, and no server that isn’t there',
    (language) => {
      setup(language)
      for (const { name, privacy } of [AGENT_HOST, MODEL_COMPANY]) {
        expect(screen.getAllByText(new RegExp(name)).length).toBeGreaterThan(1)
        expect(screen.getByRole('link', { name: new RegExp(name) })).toHaveAttribute(
          'href',
          privacy,
        )
      }
      expect(screen.queryByText(/Cloudflare/)).not.toBeInTheDocument()
    },
  )

  it('takes no for an answer', async () => {
    const { ask, user, assistant } = setup()
    await user.click(screen.getByRole('button', { name: 'Not now' }))
    expect(window.location.hash).toBe('#/today')
    expect(assistant.store.getState().on).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })

  it('can be read again later', async () => {
    const { user } = await started()
    await user.click(screen.getByRole('button', { name: 'Assistant options' }))
    await user.click(screen.getByRole('menuitem', { name: 'What is sent, and to whom' }))
    expect(within(screen.getByRole('dialog')).getByText(/Your name, email, grades/)).toBeVisible()
  })
})

describe('the assistant for signed-in students', () => {
  const USER = { uid: 'u1', email: 'me@technion.ac.il' }

  function setupWithSignIn(signIn: (done: () => void) => Promise<void>) {
    let email: typeof USER | null = null
    const listeners = new Set<(user: typeof USER | null) => void>()
    const auth: AuthService = {
      currentUser: () => email,
      onChange: (listener) => {
        listeners.add(listener)
        listener(email)
        return () => listeners.delete(listener)
      },
      signIn: () =>
        signIn(() => {
          email = USER
          listeners.forEach((listener) => listener(email))
        }),
      signOut: async () => {},
    }
    const ask = vi.fn<AssistantClient['ask']>().mockResolvedValue({ reply: '' })
    const app = renderApp({ ask, auth, address: '#/assistant', wide: true })
    return { ...app, ask, assistant: app.assistant! }
  }

  it('says what the server in between gets and who runs it', () => {
    setupWithSignIn(async (done) => done())
    expect(screen.getByText(/The code of your Tollab account/)).toBeVisible()
    expect(screen.getByText(/could technically see what passes through/)).toBeVisible()
    expect(screen.getByRole('link', { name: /Cloudflare/ })).toHaveAttribute(
      'href',
      GATE_HOST.privacy,
    )
  })

  it('connects with Google before anything is turned on', async () => {
    const { user, ask } = setupWithSignIn(async (done) => done())
    expect(screen.getByText(/you will be asked to connect/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Agree and turn on' }))
    expect(await screen.findByRole('textbox')).toBeVisible()
    await waitFor(() => expect(ask).toHaveBeenCalled())
  })

  it('stays off when the student closes the Google window', async () => {
    const closed = Object.assign(new Error('x'), { code: 'auth/popup-closed-by-user' })
    const { user, ask, assistant } = setupWithSignIn(() => Promise.reject(closed))
    await user.click(screen.getByRole('button', { name: 'Agree and turn on' }))
    expect(screen.getByRole('button', { name: 'Agree and turn on' })).toBeEnabled()
    expect(assistant.store.getState().on).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })

  it('offers to connect when the sign-in is gone, and asks again', async () => {
    const { user, ask, assistant } = setupWithSignIn(async (done) => done())
    act(() => assistant.turnOn())
    await waitFor(() => expect(assistant.store.getState().busy).toBe(false))
    ask.mockRejectedValueOnce(new AssistantError('signIn'))
    await user.type(screen.getByRole('textbox'), 'Hi{Enter}')
    const alert = await screen.findByRole('alert')
    ask.mockResolvedValue({ reply: 'Hello' })
    await user.click(within(alert).getByRole('button', { name: /Google/ }))
    expect(await screen.findByText('Hello')).toBeVisible()
  })
})

describe('when no answer comes', () => {
  it('says when to try a stuck agent again, and only then offers it', async () => {
    const { ask, say, assistant } = await started()
    ask.mockRejectedValue(new AssistantError('resting', 21 * 60_000))
    await say('Hi')
    expect(screen.getByRole('alert')).toHaveTextContent('Try again after 11:22.')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    // It couldn't answer the suggestions either.
    expect(screen.queryByRole('button', { name: 'Plan my week' })).toBeNull()
    act(() => assistant.store.setState({ restUntil: Date.now() - 1 }))
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Plan my week' })).toBeVisible()
  })

  it('offers no retry once the day is used up, and says how many are left before', async () => {
    const { ask, say, assistant } = await started()
    act(() => assistant.store.setState({ left: 6 }))
    expect(screen.queryByText(/left today/)).toBeNull()
    act(() => assistant.store.setState({ left: 1 }))
    expect(screen.getByText('1 message left today')).toBeVisible()
    ask.mockRejectedValue(new AssistantError('limit'))
    await say('Hi')
    expect(screen.getByRole('alert')).toHaveTextContent('You can write again tomorrow')
    expect(screen.queryByText('No messages left today')).toBeNull() // the message says it
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Plan my week' })).toBeNull()
  })
})

describe('the assistant page', () => {
  it('says what is sent, and sends nothing before it is turned on', async () => {
    const { ask, user } = setup()
    expect(screen.getByRole('heading', { name: 'What is sent' })).toBeVisible()
    expect(ask).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Agree and turn on' }))
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('textbox')).toBeVisible()
  })

  it('shows a change with a way to undo it', async () => {
    const { ask, say, user, semesterNow } = await started()
    ask.mockResolvedValue({ reply: 'Added it.', changes: [add] })
    await say('Sheet 1 is due Sunday')
    const chat = within(screen.getByRole('log'))
    expect(chat.getByText('Sheet 1 is due Sunday')).toBeVisible()
    expect(chat.getByText('Added it.')).toBeVisible()
    expect(chat.getByText('Homework added')).toBeVisible()
    expect(semesterNow().courses[1]!.homework).toHaveLength(2)
    await user.click(chat.getByRole('button', { name: 'Undo' }))
    expect(chat.getByText('Undone')).toBeVisible()
    expect(semesterNow().courses[1]!.homework).toHaveLength(1)
  })

  it('leads from a change to its place', async () => {
    const { ask, say, user, semesterNow } = await started()
    const midterm = { type: 'exam_date', course: 'algebra', exam: 'midterm', date: '2027-01-10' }
    ask.mockResolvedValue({ reply: 'Added them.', changes: [add, midterm] })
    await say('Sheet 1 is due Sunday, and the midterm is on 10 January')
    const added = semesterNow().courses[1]!.homework[1]!
    const link = screen.getByRole('link', { name: 'Homework added' })
    expect(link).toHaveAttribute('href', `#/course/algebra/homework/${added.id}`)
    await user.click(screen.getByRole('link', { name: 'Exam date saved' }))
    expect(await screen.findByRole('heading', { name: 'Algebra', level: 1 })).toBeVisible()
  })

  it('asks before deleting', async () => {
    const { ask, say, user, semesterNow } = await started()
    const remove = { type: 'delete_homework', homework: 'nodate' }
    ask.mockResolvedValue({ reply: 'Sure?', changes: [remove] })
    await say('delete the project')
    expect(screen.getByText('Delete this homework?')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(screen.getByText('Skipped')).toBeVisible()
    expect(semesterNow().courses[1]!.homework).toHaveLength(1)
  })

  it('sends a choice as the next message', async () => {
    const { ask, say, user } = await started()
    ask.mockResolvedValue({ reply: 'Which one?', choices: ['Sheet 8', 'Sheet 9'] })
    await say('I finished it')
    await user.click(screen.getByRole('button', { name: 'Sheet 9' }))
    await waitFor(() => expect(ask.mock.lastCall![0].prompt).toBe('Sheet 9'))
  })

  it('says what went wrong and tries again', async () => {
    const { ask, say, user } = await started()
    ask.mockRejectedValueOnce(new Error('x'))
    await say('Hi')
    expect(screen.getByRole('alert')).toHaveTextContent('didn’t manage to answer')
    ask.mockResolvedValue({ reply: 'Hello' })
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Hello')).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('announces suggestions of the daily check on Today', async () => {
    const { ask, assistant, open, user, semesterNow } = setup()
    ask.mockResolvedValue({ reply: 'A busy week.', changes: [add] })
    await open('#/today')
    assistant.turnOn()
    const note = await screen.findByRole('link', {
      name: 'The assistant has suggestions for your week',
    })
    expect(semesterNow().courses[1]!.homework).toHaveLength(1)
    await user.click(note)
    await open('#/assistant')
    await user.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(semesterNow().courses[1]!.homework).toHaveLength(2)
    expect(assistant.store.getState().unread).toBe(false)
  })

  it('is nowhere to be found in a build without it', async () => {
    renderApp({ wide: true })
    expect(screen.queryByRole('link', { name: 'Assistant' })).toBeNull()
  })

  it.each<Language>(['he', 'ar'])('reads right to left in %s', (language) => {
    setup(language)
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByRole('main')).toHaveTextContent('Kotama')
  })

  it('warns about an odd date, and asks about it on its own', async () => {
    const { ask, assistant, user, semesterNow } = await started()
    const sheet = (title: string, due_date: string) => ({ ...add, title, due_date })
    ask.mockResolvedValue({
      reply: 'Found these.',
      changes: [
        { type: 'homework_rules', course: 'algebra', name: 'Sheet', total: 10, required: 8 },
        sheet('Sheet 1', '2026-12-27'),
        sheet('Sheet 2', '2026-11-08'),
      ],
    })
    await act(() => assistant.send('', new File([''], 'syllabus.pdf')))
    expect(screen.getByText('Hand in 8 of 10')).toBeVisible()
    expect(screen.getByText('This date has passed')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Accept the 2 without a warning' }))
    const { homework, homeworkGroups } = semesterNow().courses[1]!
    expect(homework.map(({ title }) => title)).toEqual(['Project', 'Sheet 1'])
    expect(homework[1]!.groupId).toBe(homeworkGroups[0]!.id)
    await user.click(screen.getByRole('button', { name: 'Undo all 2' }))
    expect(semesterNow().courses[1]!.homework).toHaveLength(1)
    expect(semesterNow().courses[1]!.homeworkGroups).toHaveLength(0)
  })

  it.each([true, false])('answers over any page, with the same chat (wide: %s)', async (wide) => {
    const { ask, assistant, open, user } = setup('en', wide)
    await open('#/course/algebra')
    expect(screen.queryByRole('button', { name: 'Ask the assistant' })).toBeNull()
    act(() => assistant.turnOn())
    await waitFor(() => expect(assistant.store.getState().busy).toBe(false))
    await user.click(screen.getByRole('button', { name: 'Ask the assistant' }))
    const panel = within(screen.getByRole('dialog', { name: 'Assistant' }))
    ask.mockResolvedValue({ reply: 'On Sunday.' })
    await user.type(panel.getByRole('textbox'), 'when is this due?{Enter}')
    expect(await panel.findByText('On Sunday.')).toBeVisible()
    expect(ask.mock.lastCall![0].context).toContain('"open_course":"algebra"')
    await open('#/assistant')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('On Sunday.')).toBeVisible()
  })
})

describe('a card of the assistant', () => {
  it('shows the date that is replaced', async () => {
    const { ask, say } = await started()
    ask.mockResolvedValue({
      reply: 'Changed them.',
      changes: [
        { type: 'edit_homework', homework: 'soon', due_date: '2026-12-29', due_time: '15:00' },
        { type: 'edit_homework', homework: 'late', due_date: '', title: 'Sheet 8b' },
        { type: 'edit_homework', homework: 'nodate', due_date: '2026-12-30' },
        { type: 'exam_date', course: 'calc', exam: 'A', date: '2027-02-09' },
        { type: 'exam_date', course: 'algebra', exam: 'B', date: '2027-03-10' },
      ],
    })
    await say('new dates')
    const cards = screen
      .getAllByRole('listitem')
      .map((item) => item.textContent)
      .filter((text) => /^(Homework|Exam)/.test(text))
    expect(cards).toEqual([
      expect.stringMatching(/Tue 29 Dec, 15:00Instead of Thu 24 Dec, 12:00/),
      expect.stringMatching(/No due dateInstead of Sheet 8, Tue 22 Dec/),
      expect.not.stringContaining('Instead'),
      expect.stringMatching(/Tue 9 FebInstead of Sun 7 Feb/),
      expect.not.stringContaining('Instead'),
    ])
  })
})

describe('files dragged onto the chat', () => {
  const MOODLE = [
    'BEGIN:VCALENDAR',
    'PRODID:-//Moodle Pty Ltd//NONSGML Moodle Version 2024//EN',
    'BEGIN:VEVENT',
    'UID:1@moodle',
    'SUMMARY:Sheet 9 is due',
    'DESCRIPTION:ask Dana at https://moodle.example/?token=secret',
    'CATEGORIES:Algebra',
    'DTSTART:20990107T215900Z',
    'DTEND:20990107T215900Z',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const drag = (type: 'dragOver' | 'drop', ...files: File[]) =>
    fireEvent[type](document.body, { dataTransfer: { types: ['Files'], files } })
  const pdf = (name = 'syllabus.pdf') => new File(['x'], name, { type: 'application/pdf' })

  it('says where to drop, and attaches the file without sending it', async () => {
    const { ask } = await started()
    ask.mockClear()
    drag('dragOver')
    expect(screen.getByText('Drop the file here')).toBeInTheDocument()
    drag('drop', pdf())
    expect(screen.queryByText('Drop the file here')).not.toBeInTheDocument()
    expect(screen.getByText('syllabus.pdf')).toBeInTheDocument()
    expect(ask).not.toHaveBeenCalled()
  })

  it('leaves text that is dragged alone', async () => {
    await started()
    fireEvent.dragOver(document.body, { dataTransfer: { types: ['text/plain'], files: [] } })
    expect(screen.queryByText('Drop the file here')).not.toBeInTheDocument()
  })

  it('takes one file, and says no to what it can’t read', async () => {
    await started()
    drag('drop', pdf('a.pdf'), pdf('b.pdf'))
    expect(screen.getByText('a.pdf')).toBeInTheDocument()
    expect(screen.queryByText('b.pdf')).not.toBeInTheDocument()
    expect(screen.getByText(/Only the first file/)).toBeInTheDocument()
    drag('drop', new File(['x'], 'notes.docx'))
    expect(screen.getByText(/couldn’t be read/)).toBeInTheDocument()
  })

  it('adds the homework of a Moodle calendar without asking the agent', async () => {
    const { ask, user, assistant } = await started()
    ask.mockClear()
    drag('drop', new File([MOODLE], 'icalexport.ics', { type: 'text/calendar' }))
    const dialog = await screen.findByRole('dialog', { name: 'Homework from Moodle' })
    expect(within(dialog).getByText(/Sheet 9/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /^Add 1/ }))
    expect(assistant.store.getState().messages.at(-1)).toMatchObject({
      from: 'assistant',
      text: 'From Moodle: added 1 piece of homework',
    })
    expect(ask).not.toHaveBeenCalled()

    // What the event says besides its name and date stays here, also later.
    await user.type(screen.getByRole('textbox'), 'Hi{Enter}')
    await waitFor(() => expect(ask).toHaveBeenCalled())
    const { context } = ask.mock.calls[0]![0]
    expect(context).toContain('Sheet 9')
    expect(context).not.toMatch(/Dana|token|icalexport/)
  })

  it('explains a calendar that isn’t from Moodle', async () => {
    await started()
    drag('drop', new File(['BEGIN:VCALENDAR\r\nEND:VCALENDAR'], 'a.ics'))
    expect(await screen.findByText('This calendar file is not from Moodle.')).toBeInTheDocument()
  })
})
