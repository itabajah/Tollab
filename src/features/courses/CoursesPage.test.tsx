import { screen } from '@testing-library/react'
import { renderApp, winter } from '../../../tests/renderApp'

describe('CoursesPage', () => {
  it('sums up each course', () => {
    renderApp({ address: '#/courses' })
    const card = screen.getByRole('link', { name: /חשבון/ })
    expect(card).toHaveTextContent('In class until 12:30, טאוב 2')
    expect(card).toHaveTextContent('1 late, 1 to do, 1 to watch')
    expect(card).toHaveTextContent('Exam in 46 days')
    expect(card).toHaveTextContent('Homework 1/3')
    expect(card).toHaveTextContent('Lectures 1/2')
    expect(screen.getByRole('link', { name: /Algebra/ })).toHaveTextContent('Today 14:30')
  })

  it('offers the import while there are no courses', async () => {
    const { user } = renderApp({ address: '#/courses', semester: winter({ courses: [] }) })
    await user.click(screen.getByRole('button', { name: 'Import from Cheesefork' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Import' })).toBeInTheDocument()
  })

  it('changes the order', async () => {
    const { user, semesterNow } = renderApp({ address: '#/courses' })
    await user.click(screen.getByRole('button', { name: 'Change order' }))
    expect(screen.getByRole('button', { name: 'Move Algebra down' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Move Algebra up' }))
    expect(semesterNow().courses.map((c) => c.id)).toEqual(['algebra', 'calc'])
  })

  it('adds a course and opens its page', async () => {
    const { user, semesterNow } = renderApp({ address: '#/courses' })
    await user.click(screen.getByRole('button', { name: 'Add a course' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(screen.getAllByRole('button', { name: /^Add/ }).at(-1)!)
    expect(dialog).toHaveTextContent('Enter the name of the course')
    await user.type(screen.getByLabelText('Course name'), 'Physics{Enter}')
    expect(semesterNow().courses.at(-1)!.name).toBe('Physics')
    expect(await screen.findByRole('heading', { level: 1, name: 'Physics' })).toBeInTheDocument()
  })
})
