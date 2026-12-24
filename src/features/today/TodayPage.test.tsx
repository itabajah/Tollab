import { screen, within } from '@testing-library/react'
import { courses, renderApp, winter } from '../../../tests/renderApp'

const section = (name: string) => within(screen.getByRole('region', { name }))

describe('TodayPage', () => {
  it('lists finished homework of all courses, and takes a tick back', async () => {
    const { user, semesterNow } = renderApp()
    expect(screen.queryByRole('checkbox', { name: 'Sheet 7' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Project' }))
    await user.click(screen.getByRole('button', { name: 'Show 2 done' }))
    const done = screen.getByRole('list', { name: 'Done homework' })
    // The one without a date comes last.
    expect(done).toHaveTextContent(/Sheet 7.*Project/)
    await user.click(screen.getByRole('checkbox', { name: 'Sheet 7' }))
    expect(semesterNow().courses[0]!.homework.every((hw) => !hw.completed)).toBe(true)
    expect(screen.getByRole('button', { name: 'Hide done' })).toBeInTheDocument()
  })

  it('shows the class in session, what comes after it and what is due', () => {
    renderApp()
    expect(screen.getByText(/until 12:30/)).toBeInTheDocument()
    expect(screen.getByText('1 h 30 min left')).toBeInTheDocument()
    expect(screen.getByTestId('elapsed')).toHaveStyle({ width: '25%' })

    const later = section('Later today')
    expect(later.getByText('2 h free')).toBeInTheDocument()
    expect(later.getByText('Algebra')).toBeInTheDocument()

    const todo = section('To do')
    expect(todo.getByText('1 late, 1 due by tomorrow')).toBeInTheDocument()
    expect(todo.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual([
      'Sheet 8',
      'Sheet 9',
      'Project',
    ])
    expect(section('Tomorrow').getByText('Tutorial')).toBeInTheDocument()
    expect(section('To watch').getByRole('link')).toHaveAttribute(
      'href',
      '#/course/calc/recordings',
    )
  })

  it('ticks homework off, with an undo', async () => {
    const { user, semesterNow } = renderApp()
    const isDone = () => semesterNow().courses[0]!.homework.find((h) => h.id === 'late')!.completed
    await user.click(screen.getByRole('checkbox', { name: 'Sheet 8' }))
    expect(isDone()).toBe(true)
    expect(screen.queryByRole('checkbox', { name: 'Sheet 8' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(isDone()).toBe(false)
  })

  it('counts down to the next class and does not list it twice', () => {
    renderApp({ now: '2026-12-23T13:30' })
    expect(screen.getByText('in 1 h')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Later today' })).not.toBeInTheDocument()
  })

  it('leads with the exams once classes are over', () => {
    renderApp({ now: '2027-02-05T09:00' })
    expect(screen.getByText('2 days left')).toBeInTheDocument()
    const before = section('Before this exam')
    expect(before.getByText('1 recording to watch')).toBeInTheDocument()
    expect(before.getByRole('checkbox', { name: 'Sheet 8' })).toBeInTheDocument()
    expect(section('After it').getByText('7 days between')).toBeInTheDocument()
    expect(section('To do').queryByText('Sheet 8')).not.toBeInTheDocument()
  })

  it.each([
    ['2026-12-23T18:00', 'Done for today'],
    ['2026-12-25T10:00', 'None today'],
    ['2026-10-01T10:00', 'Sunday 25 October'],
    ['2027-04-20T10:00', 'Finished'],
  ])('says what is going on at %s', (now, text) => {
    renderApp({ now })
    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('asks for class times when there are none', () => {
    renderApp({ semester: winter({ courses: [{ ...courses[1]!, schedule: [] }] }) })
    expect(screen.getByRole('link', { name: 'No class times yet' })).toBeInTheDocument()
  })

  it('shortens a long list', async () => {
    const homework = Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, title: `Sheet ${i}` }))
    const { user } = renderApp({ semester: winter({ courses: [{ ...courses[1]!, homework }] }) })
    const todo = section('To do')
    expect(todo.getAllByRole('checkbox')).toHaveLength(8)
    await user.click(todo.getByRole('button', { name: 'Show all 12' }))
    expect(todo.getAllByRole('checkbox')).toHaveLength(12)
  })

  it('adds the week in a wide window', () => {
    renderApp({ wide: true })
    expect(section('This week').getByRole('link', { name: 'Open week' })).toBeInTheDocument()
    expect(screen.getByText('Week 9 of 14')).toBeInTheDocument()
  })
})
