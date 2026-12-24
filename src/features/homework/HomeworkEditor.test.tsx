import { act, fireEvent, screen } from '@testing-library/react'
import { renderApp } from '../../../tests/renderApp'

it('keeps a pasted link that was not added before closing', async () => {
  const { user, semesterNow } = renderApp({ address: '#/course/calc' })
  await user.click(screen.getByRole('button', { name: 'Sheet 9' }))
  await user.type(screen.getByLabelText('Links'), 'example.com/sheet')
  await user.click(screen.getByRole('button', { name: 'Close' }))
  const homework = semesterNow().courses[0]!.homework.find((hw) => hw.id === 'soon')!
  expect(homework.links).toMatchObject([{ url: expect.stringContaining('example.com/sheet') }])
})

describe('the due date of homework', () => {
  const open = async () => {
    const app = renderApp({ address: '#/course/calc' })
    await app.user.click(screen.getByRole('button', { name: 'Sheet 9' }))
    const due = () => {
      const { dueDate, dueTime } = app
        .semesterNow()
        .courses[0]!.homework.find((hw) => hw.id === 'soon')!
      return `${dueDate} ${dueTime}`
    }
    const date = screen.getByLabelText<HTMLInputElement>('Due date')
    const type = (value: string) => fireEvent.change(date, { target: { value } })
    act(() => date.focus())
    return { ...app, date, due, type }
  }

  it('is saved when the user is done with it, not while it is typed', async () => {
    const { user, due, type } = await open()
    type('0020-01-05')
    type('2027-01-05')
    expect(due()).toBe('2026-12-24 12:00')
    await user.click(screen.getByLabelText('Time, optional'))
    expect(due()).toBe('2026-12-24 12:00')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(due()).toBe('2027-01-05 12:00')
  })

  it('is saved when the page closes', async () => {
    const { due, type } = await open()
    type('2027-01-05')
    window.dispatchEvent(new Event('beforeunload'))
    expect(due()).toBe('2027-01-05 12:00')
  })

  it('completes a year of two digits, and drops one that makes no sense', async () => {
    const { user, date, due, type } = await open()
    type('0027-01-05')
    await user.keyboard('{Enter}')
    expect(due()).toBe('2027-01-05 12:00')
    type('0202-01-05')
    await user.keyboard('{Enter}')
    expect(due()).toBe('2027-01-05 12:00')
    expect(date).toHaveValue('2027-01-05')
  })

  it('keeps the saved date when a new one is left half typed, and can be emptied', async () => {
    const { user, date, due, type } = await open()
    Object.defineProperty(date, 'validity', { value: { badInput: true }, configurable: true })
    type('')
    await user.keyboard('{Enter}')
    expect(due()).toBe('2026-12-24 12:00')
    Object.defineProperty(date, 'validity', { value: { badInput: false } })
    type('')
    await user.keyboard('{Enter}')
    // Without a date there is no time either.
    expect(due()).toBe(' ')
  })
})
