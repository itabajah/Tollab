import { act, screen, waitFor, within } from '@testing-library/react'
import type { AssistantClient } from '@/services/assistant/client'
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
  await app.user.click(screen.getByRole('button', { name: 'Turn on the assistant' }))
  await waitFor(() => expect(app.assistant.store.getState().busy).toBe(false))
  const say = async (text: string) => {
    await app.user.type(screen.getByRole('textbox'), `${text}{Enter}`)
    await waitFor(() => expect(app.assistant.store.getState().busy).toBe(false))
  }
  return { ...app, say }
}

describe('the assistant page', () => {
  it('says what is sent, and sends nothing before it is turned on', async () => {
    const { ask, user } = setup()
    expect(screen.getByRole('heading', { name: 'What is sent' })).toBeVisible()
    expect(ask).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Turn on the assistant' }))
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
