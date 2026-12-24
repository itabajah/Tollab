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

  it('keeps the free weeks between classes and exams', () => {
    renderApp({ address: '#/semester', semester: winter({ customExams: custom }) })
    const starts = screen.getAllByRole('rowheader').map((row) => row.textContent)
    // Classes end in the week of 24 January, and the first exam is in the week of 7 February.
    expect(starts).toContain('Jan 31')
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
