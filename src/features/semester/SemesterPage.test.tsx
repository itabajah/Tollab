import { screen, within } from '@testing-library/react'
import { renderApp, winter } from '../../../tests/renderApp'

const custom = [{ id: 'x', name: 'English test', date: '2027-02-10' }]

describe('SemesterPage', () => {
  it.each([
    ['phone', false],
    ['desktop', true],
  ])('maps homework and exams by week on a %s', (_, wide) => {
    renderApp({ wide, address: '#/semester', semester: winter({ customExams: custom }) })
    const map = within(screen.getByRole('table'))
    expect(map.getByRole('link', { name: 'Sheet 7, Tue 15 Dec, done' })).toBeInTheDocument()
    expect(map.getByRole('link', { name: 'Sheet 8, Tue 22 Dec, late' })).toBeInTheDocument()
    expect(map.getByRole('link', { name: 'Sheet 9, Thu 24 Dec, open' })).toHaveAttribute(
      'href',
      '#/course/calc/homework/soon',
    )
    expect(map.getByRole('link', { name: 'Exam: Algebra, Moed A, Sun 14 Feb' })).toHaveAttribute(
      'href',
      '#/course/algebra/exam/A',
    )
    expect(map.getByRole('img', { name: 'Exam: English test, Wed 10 Feb' })).toBeInTheDocument()
  })

  it('leaves an exam out of the plan and puts it back', async () => {
    const { user, semesterNow } = renderApp({ address: '#/semester' })
    await user.click(screen.getByRole('button', { name: 'Options for חשבון 1מ׳ Moed B' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Leave out of my plan' }))
    expect(semesterNow().hiddenExamIds).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Put חשבון 1מ׳ Moed B back' }))
    expect(semesterNow().hiddenExamIds).toHaveLength(0)
  })

  it('adds and deletes an exam of one’s own', async () => {
    const { user, semesterNow } = renderApp({
      address: '#/semester',
      semester: winter({ customExams: custom }),
    })
    await user.click(screen.getByRole('button', { name: 'Add another exam' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Options for English test' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(semesterNow().customExams).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(semesterNow().customExams).toHaveLength(1)
  })

  it('asks for the class dates when they are missing', async () => {
    const { user } = renderApp({
      address: '#/semester',
      semester: winter({ startDate: '', endDate: '', courses: [] }),
    })
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add the dates' }))
    expect(await screen.findByLabelText('First day of classes')).toBeInTheDocument()
  })
})
