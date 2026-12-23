import { fireEvent, screen, within } from '@testing-library/react'
import { courses, renderApp, winter } from '../../../tests/renderApp'

const section = (name: string) => within(screen.getByRole('region', { name }))
const midterm = { id: 'm', moed: 'A' as const, date: '2026-12-24', start: '17:00', end: '19:00' }
const semester = (more = {}) =>
  winter({ courses: [{ ...courses[0]!, midterms: [{ ...midterm, ...more }] }, courses[1]!] })

describe('midterms', () => {
  it('adds, edits and deletes one on the course page', async () => {
    const { user, semesterNow } = renderApp({ address: '#/course/calc' })
    const exams = section('Exams')
    await user.click(exams.getByRole('button', { name: 'Add midterm' }))
    fireEvent.change(exams.getByLabelText('Midterm date'), { target: { value: '2026-12-30' } })
    await user.type(exams.getByLabelText('Note, optional'), 'Room 5')
    await user.click(exams.getByRole('button', { name: 'Add midterm' }))
    expect(semesterNow().courses[0]!.midterms).toMatchObject([
      { moed: 'A', date: '2026-12-30', start: '', note: 'Room 5' },
    ])
    expect(screen.getByText('Midterm in 7 days.')).toBeInTheDocument()
    await user.click(exams.getByRole('button', { name: /^Midterm/ }))
    await user.selectOptions(exams.getByLabelText('Moed'), 'B')
    await user.click(exams.getByRole('button', { name: 'Save' }))
    await user.click(exams.getByRole('button', { name: /^Midterm, Moed B/ }))
    await user.click(exams.getByRole('button', { name: 'Delete' }))
    expect(semesterNow().courses[0]!.midterms).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(semesterNow().courses[0]!.midterms).toHaveLength(1)
  })

  it('shows in the week, on the semester map and on the exam roadmap, and can be left out', async () => {
    const { user, open, semesterNow } = renderApp({ address: '#/week', semester: semester() })
    expect(screen.getByRole('link', { name: /^Midterm: / })).toHaveAttribute(
      'href',
      '#/course/calc/midterm/m',
    )
    await open('#/semester')
    expect(
      within(screen.getByRole('table')).getByRole('link', { name: /, Midterm, Thu 24 Dec$/ }),
    ).toBeInTheDocument()
    await open('#/exams')
    await user.click(
      section('Exam roadmap').getByRole('button', { name: /^Options for .* Midterm$/ }),
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Leave out of my plan' }))
    expect(semesterNow().hiddenExamIds).toEqual(['calc:midterm:m'])
  })

  it('leads Today until it ends, without hiding the classes of that day', () => {
    const today = { ...midterm, date: '2026-12-23', start: '09:00', end: '13:00' }
    renderApp({ semester: semester(today) })
    expect(screen.getByText(/Exam today/)).toHaveTextContent('Midterm')
    expect(section('Classes today').getByText('Algebra')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'After it' })).not.toBeInTheDocument()
  })

  it('gives the day back to the classes once it is over', () => {
    renderApp({
      semester: semester({ date: '2026-12-23', start: '08:00', end: '10:00' }),
    })
    expect(screen.getByText(/until 12:30/)).toBeInTheDocument()
  })

  it('takes its hidden mark and study hours along when the course is deleted', () => {
    const { session, semesterNow } = renderApp({
      semester: {
        ...semester(),
        hiddenExamIds: ['calc:midterm:m', 'algebra:A'],
      },
    })
    const store = session.appStore.getState()
    store.updateStudyPlan('winter', { hours: { 'calc:midterm:m': 5, 'algebra:A': 9 } })
    store.removeCourse('calc')
    expect(semesterNow().hiddenExamIds).toEqual(['algebra:A'])
    expect(semesterNow().studyPlan.hours).toEqual({ 'algebra:A': 9 })
  })
})
