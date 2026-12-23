import { screen, waitFor, within } from '@testing-library/react'
import type { AssistantQuestion } from '@/services/assistant/client'
import type { Language } from '@/lib/i18n/languages'
import { renderApp } from '../../../tests/renderApp'

const add = { type: 'add_homework', course: 'algebra', title: 'Sheet 1', due_date: '2026-12-27' }

function setup(language: Language = 'en', wide = true) {
  const ask = vi.fn<(question: AssistantQuestion) => Promise<unknown>>()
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
})
