import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { courses, renderApp, winter } from '../../../tests/renderApp'

const section = (name: string) => within(screen.getByRole('region', { name }))
const semester = (studyPlan = {}) =>
  winter({
    courses: [
      { ...courses[0]!, midterms: [{ id: 'm', date: '2026-12-24' }] },
      { ...courses[1]!, midterms: [{ id: 'n', date: '2026-12-25' }] },
    ],
    studyPlan,
  })
const planned = {
  hours: { 'calc:midterm:m': 2, 'algebra:midterm:n': 1 },
  hoursByWeekday: [0, 0, 0, 3, 0, 0, 0],
}

/** The clock is stopped in tests; this moves it and wakes the page. */
const moveClock = (time: string) =>
  act(async () => {
    vi.setSystemTime(new Date(time))
    document.dispatchEvent(new Event('visibilitychange'))
  })

describe('study plan', () => {
  it('spreads the hours an exam needs, and says what does not fit', async () => {
    const { user, semesterNow } = renderApp({ address: '#/semester', semester: semester() })
    const plan = section('Study plan')
    expect(plan.getByText('No study sessions planned yet.')).toBeInTheDocument()
    await user.type(plan.getByLabelText(/^Hours for חשבון.*Midterm$/), '6{Enter}')
    expect(semesterNow().studyPlan.hours).toEqual({ 'calc:midterm:m': 6 })
    expect(section('Study plan').getByText('Today')).toBeInTheDocument()
    expect(section('Study plan').getByRole('status')).toHaveTextContent('2 h don’t fit before')
    await user.click(section('Study plan').getByRole('button', { name: /^Time to study/ }))
    await user.clear(screen.getByLabelText('Hours on Wednesday'))
    await user.type(screen.getByLabelText('Hours on Wednesday'), '8')
    await user.click(section('Study plan').getByRole('button', { name: 'Save' }))
    expect(section('Study plan').queryByRole('status')).not.toBeInTheDocument()
    expect(section('Study plan').getByText('4 h to 8 h a day')).toBeInTheDocument()
  })

  it('shows today’s sessions, ticks them off and back on', async () => {
    const { user, semesterNow } = renderApp({ semester: semester(planned) })
    expect(section('Study today').getByText('3 h planned')).toBeInTheDocument()
    const box = () => section('Study today').getByRole('checkbox', { name: /Algebra/ })
    await user.click(box())
    expect(semesterNow().studyPlan.sessions.filter((s) => s.done)).toMatchObject([
      { examId: 'algebra:midterm:n', hours: 1 },
    ])
    expect(section('Study today').getByText('2 h planned')).toBeInTheDocument()
    await user.click(box())
    expect(section('Study today').getByText('3 h planned')).toBeInTheDocument()
  })

  it('times a session and marks it done when the time is up', async () => {
    const { user, semesterNow } = renderApp({ semester: semester(planned) })
    await user.click(screen.getByRole('button', { name: /Start studying for Algebra/ }))
    expect(screen.getByRole('timer')).toHaveTextContent('1:00:00 left')
    expect(screen.queryByRole('button', { name: /^Start studying/ })).not.toBeInTheDocument()
    await moveClock('2026-12-23T11:30')
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await moveClock('2026-12-23T13:00')
    expect(semesterNow().studyPlan.sessions.some((s) => s.done)).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    await moveClock('2026-12-23T13:30')
    await waitFor(() => expect(screen.queryByRole('timer')).not.toBeInTheDocument())
    expect(section('Study today').getByRole('checkbox', { name: /Algebra/ })).toBeChecked()
  })

  it('counts the half hours studied when stopped early, and plans the rest again', async () => {
    const { user, semesterNow } = renderApp({ semester: semester(planned) })
    await user.click(screen.getByRole('button', { name: /Start studying for חשבון/ }))
    await moveClock('2026-12-23T11:40')
    await user.click(screen.getByRole('button', { name: 'Stop early' }))
    expect(
      semesterNow()
        .studyPlan.sessions.filter((s) => s.examId === 'calc:midterm:m')
        .map((s) => [s.hours, s.done]),
    ).toEqual([
      [0.5, true],
      [1.5, false],
    ])
  })

  it('leaves days without studying free', async () => {
    const { user, semesterNow } = renderApp({
      address: '#/semester',
      semester: semester({ hours: { 'calc:A': 8 } }),
    })
    await user.click(section('Study plan').getByRole('button', { name: /^Time to study/ }))
    expect(screen.getByLabelText('Start studying for final exams')).toHaveValue('2027-01-29')
    fireEvent.change(screen.getByLabelText('Days without studying'), {
      target: { value: '2027-02-06' },
    })
    await user.click(section('Study plan').getByRole('button', { name: 'Save' }))
    const { daysOff, finalsFrom, sessions } = semesterNow().studyPlan
    expect(daysOff).toEqual(['2027-02-06'])
    expect(finalsFrom).toBe('')
    expect(sessions.at(-1)!.date).toBe('2027-02-05')
  })
})
