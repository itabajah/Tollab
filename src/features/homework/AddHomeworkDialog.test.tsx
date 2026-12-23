import { screen } from '@testing-library/react'
import { renderApp, winter } from '../../../tests/renderApp'

async function openDialog(semester = winter()) {
  const app = renderApp({ semester, address: '#/week' })
  await app.user.click(screen.getByRole('button', { name: 'Add homework' }))
  return { ...app, input: () => screen.getByLabelText(/Type it/) }
}

describe('AddHomeworkDialog', () => {
  it('reads the course, the day and the time from one line', async () => {
    const { user, input, semesterNow } = await openDialog()
    await user.type(input(), 'גיליון 10 חשבון יום ראשון 23:59')
    expect(screen.getByText('Due Sunday 27 December, 23:59')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'חשבון 1מ׳' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.keyboard('{Enter}')
    expect(semesterNow().courses[0]!.homework.at(-1)).toMatchObject({
      title: 'גיליון 10',
      dueDate: '2026-12-27',
      dueTime: '23:59',
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('asks for what is missing', async () => {
    const { user, input, semesterNow } = await openDialog()
    const add = () => user.click(screen.getByRole('button', { name: 'Add homework' }))
    await add()
    expect(screen.getByText('Write what the homework is')).toBeInTheDocument()
    expect(screen.getByText('Pick the course')).toBeInTheDocument()

    await user.type(input(), 'Essay')
    await user.click(screen.getByRole('button', { name: 'Algebra' }))
    await user.click(screen.getByRole('button', { name: 'In a week' }))
    await user.click(screen.getByRole('button', { name: 'Add notes or a link' }))
    await user.type(screen.getByLabelText('Notes'), 'Two pages')
    await user.type(screen.getByLabelText('Link'), 'example.com')
    await add()
    const added = semesterNow().courses[1]!.homework.at(-1)!
    expect(added).toMatchObject({ title: 'Essay', dueDate: '2026-12-30', notes: 'Two pages' })
    expect(added.links).toHaveLength(1)
  })

  it('leads to adding a course when there is none', async () => {
    const { user } = await openDialog(winter({ courses: [] }))
    await user.click(await screen.findByRole('button', { name: 'Add a course' }))
    expect(await screen.findByRole('dialog', { name: 'Add a course' })).toBeInTheDocument()
  })
})
