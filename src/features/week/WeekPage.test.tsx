import { screen } from '@testing-library/react'
import { renderApp, winter } from '../../../tests/renderApp'

describe('WeekPage', () => {
  it('shows the classes with their room, the time now, and what is due', () => {
    renderApp({ address: '#/week' })
    expect(
      screen.getByRole('link', { name: 'חשבון 1מ׳, Lecture, Wed 10:30 to 12:30, טאוב 2' }),
    ).toHaveAttribute('href', '#/course/calc')
    expect(screen.getByTestId('now-line')).toBeInTheDocument()
    expect(screen.getByText('Wed 23')).toHaveAttribute('aria-current', 'date')
    expect(screen.getByRole('link', { name: 'Sheet 9' })).toHaveAttribute(
      'href',
      '#/course/calc/homework/soon',
    )
  })

  it('moves to other weeks and back', async () => {
    const { user } = renderApp({ address: '#/week' })
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    expect(screen.getByRole('heading', { name: 'Week 10' })).toBeInTheDocument()
    expect(screen.queryByTestId('now-line')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Previous week' }))
    await user.click(screen.getByRole('button', { name: 'Previous week' }))
    expect(screen.getByRole('heading', { name: 'Week 8' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'This week' }))
    expect(screen.getByRole('heading', { name: 'Week 9' })).toBeInTheDocument()
  })

  it('leaves classes out on days off, and shows exams instead once classes end', () => {
    renderApp({ address: '#/week', semester: winter({ daysOff: ['2026-12-23'] }) })
    expect(screen.queryByRole('link', { name: /Lecture/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Tutorial/ })).toBeInTheDocument()
  })

  it('links an exam to its place on the course page', () => {
    renderApp({ address: '#/week', now: '2027-02-08T10:00' })
    expect(screen.getByRole('link', { name: 'Exam: חשבון 1מ׳' })).toHaveAttribute(
      'href',
      '#/course/calc/exam/A',
    )
    expect(screen.queryByRole('link', { name: /Lecture/ })).not.toBeInTheDocument()
  })
})
