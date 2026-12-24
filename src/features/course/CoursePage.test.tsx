import { act, fireEvent, screen, within } from '@testing-library/react'
import { renderApp } from '../../../tests/renderApp'

const page = (address = '#/course/calc') => {
  const app = renderApp({ address })
  return { ...app, course: () => app.semesterNow().courses[0]! }
}
const section = (name: string) => within(screen.getByRole('region', { name }))

describe('CoursePage', () => {
  it('counts the recordings of each group', () => {
    renderApp({ address: '#/course/calc' })
    expect(screen.getByRole('button', { name: /^Lectures/ })).toHaveTextContent('Lectures2')
  })

  it('shows how much is done, and leaves out empty lists', async () => {
    const { user, open } = renderApp({ address: '#/course/calc' })
    const progress = () => screen.getByRole('list', { name: 'Progress' })
    expect(progress()).toHaveTextContent('Homework1/3Lectures1/2')
    await user.click(screen.getByRole('checkbox', { name: 'Sheet 9' }))
    expect(progress()).toHaveTextContent('Homework2/3')
    await open('#/course/algebra')
    expect(progress()).toHaveTextContent(/^Homework0\/1$/)
  })

  it('says what is next, and copes with a course that is gone', async () => {
    const { open } = page()
    expect(screen.getByText(/In class until 12:30/)).toBeInTheDocument()
    expect(screen.getByText('Exam in 46 days.')).toBeInTheDocument()
    await open('#/course/gone')
    expect(screen.getByRole('link', { name: 'See your courses' })).toBeInTheDocument()
  })

  it('adds homework with this course chosen', async () => {
    const { user, course } = page()
    await user.click(section('Homework').getByRole('button', { name: 'Add homework' }))
    await user.type(await screen.findByLabelText(/Type it/), 'Sheet 10 tomorrow 18:00{Enter}')
    expect(course().homework.at(-1)).toMatchObject({
      title: 'Sheet 10',
      dueDate: '2026-12-24',
      dueTime: '18:00',
    })
  })

  it('opens the homework it was linked to, and edits it in place', async () => {
    const { user, course } = page('#/course/calc/homework/soon')
    const homework = () => course().homework.find((h) => h.id === 'soon')
    const title = screen.getByLabelText('Title')
    await user.type(title, 'b')
    fireEvent.change(screen.getByLabelText('Time, optional'), { target: { value: '15:00' } })
    await user.type(screen.getByLabelText('Links'), 'example.com/sheet{Enter}')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(homework()).toMatchObject({ title: 'Sheet 9b', dueTime: '15:00' })
    await user.click(screen.getByRole('button', { name: 'Sheet 9b' }))
    expect(homework()!.links).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: /^Remove Link/ }))
    expect(homework()!.links).toHaveLength(0)
    await user.click(section('Homework').getByRole('button', { name: 'Delete' }))
    expect(homework()).toBeUndefined()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(homework()).toBeDefined()
  })

  it('sorts and hides homework', async () => {
    const { user, course } = page()
    const titles = () =>
      section('Homework')
        .getAllByRole('checkbox')
        .map((box) => box.getAttribute('aria-label'))
    expect(titles()).toEqual(['Sheet 8', 'Sheet 9', 'Sheet 7'])
    await user.click(section('Homework').getByRole('button', { name: 'Hide done' }))
    expect(titles()).toEqual(['Sheet 8', 'Sheet 9'])
    await user.click(screen.getByRole('button', { name: 'Homework options' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'My own order' }))
    await user.click(section('Homework').getByRole('button', { name: /^Sheet 9/ }))
    await user.click(screen.getByRole('button', { name: 'Move up' }))
    expect(
      course()
        .homework.map((h) => h.id)
        .slice(0, 2),
    ).toEqual(['soon', 'late'])
  })

  it('adds, edits and deletes a class', async () => {
    const { user, course } = page()
    const classes = section('Classes')
    await user.click(classes.getByRole('button', { name: 'Add class' }))
    await user.click(classes.getByRole('button', { name: 'Add class' }))
    expect(classes.getByRole('alert')).toHaveTextContent('Enter when it starts and ends')
    fireEvent.change(classes.getByLabelText('Starts'), { target: { value: '09:00' } })
    fireEvent.change(classes.getByLabelText('Ends'), { target: { value: '08:00' } })
    await user.click(classes.getByRole('button', { name: 'Add class' }))
    expect(classes.getByRole('alert')).toHaveTextContent('The end has to be after the start')
    fireEvent.change(classes.getByLabelText('Ends'), { target: { value: '10:00' } })
    await user.selectOptions(classes.getByLabelText('Type'), 'other')
    await user.type(classes.getByLabelText('What it is'), 'Workshop')
    await user.type(classes.getByLabelText('Room'), 'Ullmann 1')
    await user.click(classes.getByRole('button', { name: 'Add class' }))
    expect(course().schedule.at(-1)).toMatchObject({
      title: 'Workshop',
      start: '09:00',
      room: 'Ullmann 1',
    })

    await user.click(classes.getByRole('button', { name: /Workshop/ }))
    await user.click(classes.getByRole('button', { name: 'Delete' }))
    expect(course().schedule).toHaveLength(2)
  })

  it('keeps what was typed when other rows are opened, and when its own is folded', async () => {
    const { user, course } = page()
    const classes = section('Classes')
    const lecture = () => classes.getByRole('button', { name: /^Wed.*lecture/ })
    await user.click(lecture())
    await user.type(classes.getByLabelText('Room'), '5')
    await user.click(classes.getByRole('button', { name: /^Thu/ }))
    await user.click(classes.getByRole('button', { name: 'Add class' }))
    const rooms = () => classes.getAllByLabelText<HTMLInputElement>('Room')
    expect(rooms().map((input) => input.value)).toEqual(['טאוב 25', '', ''])
    await user.click(lecture())
    expect(rooms()[0]).not.toBeVisible()
    await user.click(lecture())
    expect(rooms()[0]).toBeVisible()
    await user.click(classes.getAllByRole('button', { name: 'Save' })[0]!)
    expect(course().schedule[0]!.room).toBe('טאוב 25')
    // Saving one leaves the others as they are.
    expect(rooms()).toHaveLength(2)

    const exams = section('Exams')
    await user.click(exams.getByRole('button', { name: 'Add midterm' }))
    await user.type(exams.getByLabelText('Note, optional'), 'Until week 6')
    await user.click(exams.getByRole('button', { name: /^Moed A/ }))
    expect(exams.getByLabelText('Note, optional')).toHaveValue('Until week 6')

    const details = section('Details')
    await user.click(details.getByRole('button', { name: /^Notes/ }))
    await user.type(details.getByLabelText('Notes'), 'Ask about the exam')
    await user.click(details.getByRole('button', { name: /^Points/ }))
    expect(details.getByLabelText('Notes')).toHaveValue('Ask about the exam')
  })

  it('shows the newest details when a row that was only looked at opens again', async () => {
    const { user, session } = page()
    const lecture = () => section('Classes').getByRole('button', { name: /^Wed.*lecture/ })
    await user.click(lecture())
    await user.click(lecture())
    act(() =>
      session.appStore.getState().updateCourse('calc', (draft) => {
        draft.schedule[0]!.room = 'Ullmann 1'
      }),
    )
    await user.click(lecture())
    expect(section('Classes').getByLabelText('Room')).toHaveValue('Ullmann 1')
  })

  it('edits and deletes an exam', async () => {
    const { user, course } = page()
    const exams = section('Exams')
    await user.click(exams.getByRole('button', { name: /Moed B/ }))
    fireEvent.change(exams.getByLabelText('Starts, optional'), { target: { value: '09:00' } })
    await user.click(exams.getByRole('button', { name: 'Save' }))
    expect(course().exams.moedBStart).toBe('09:00')
    await user.click(exams.getByRole('button', { name: /Moed B/ }))
    await user.click(exams.getByRole('button', { name: 'Delete' }))
    expect(course().exams).toMatchObject({ moedB: '', moedBStart: '' })
    await user.click(exams.getByRole('button', { name: 'Add exam' }))
    await user.click(exams.getByRole('button', { name: 'Add exam' }))
    expect(exams.getByRole('alert')).toHaveTextContent('Pick a date')
  })

  it('ticks, adds, edits and groups recordings', async () => {
    const { user, course } = page('#/course/calc/recordings')
    const items = () => course().recordings.tabs[0]!.items
    const recordings = section('Recordings')
    expect(recordings.getByRole('link', { name: 'Watch Lecture 2' })).toHaveAttribute(
      'href',
      'https://example.com/v',
    )
    await user.click(recordings.getByRole('checkbox', { name: 'Lecture 2 watched' }))
    expect(recordings.getByText('You watched them all.')).toBeInTheDocument()
    await user.click(recordings.getByRole('button', { name: 'Show 2 watched' }))

    await user.click(recordings.getByRole('button', { name: 'Add recording' }))
    await user.type(recordings.getByLabelText('Video link'), 'https://example.com/3{Enter}')
    expect(items()).toHaveLength(3)
    await user.click(recordings.getByRole('button', { name: 'Close' }))

    await user.click(recordings.getByRole('button', { name: 'Edit Lecture 1' }))
    await user.type(recordings.getByLabelText('Name'), '!')
    await user.click(recordings.getByRole('button', { name: 'Save' }))
    expect(items()[0]!.name).toBe('Lecture 1!')
    await user.click(recordings.getByRole('button', { name: 'Edit Lecture 1!' }))
    await user.click(recordings.getByRole('button', { name: 'Delete' }))
    expect(items()).toHaveLength(2)

    const option = async (name: string) => {
      await user.click(recordings.getByRole('button', { name: 'Recording options' }))
      await user.click(await screen.findByRole('menuitem', { name }))
    }
    await option('Add a group')
    await user.type(await screen.findByLabelText('Name'), 'Extra')
    await user.click(screen.getByRole('button', { name: 'Add group' }))
    await screen.findByRole('button', { name: 'Extra', pressed: true })
    await option('Rename Extra')
    await user.type(await screen.findByLabelText('Name'), '2{Enter}')
    await screen.findByRole('button', { name: 'Extra2' })
    // Nothing is in it, so there is nothing to ask.
    await option('Delete Extra2')
    expect(course().recordings.tabs).toHaveLength(1)
    const before = items().length
    await option('Remove all of Lectures')
    expect(await screen.findByText(`Lectures has ${before} recordings.`)).toBeInTheDocument()
    expect(items()).toHaveLength(before)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(items()).toHaveLength(0)
  })

  it('edits details in place, and deletes the course with an undo', async () => {
    const { user, semesterNow, course } = page()
    const details = section('Details')
    await user.click(details.getByRole('button', { name: /Points/ }))
    await user.type(details.getByLabelText('Points'), 'five{Enter}')
    expect(details.getByText(/Enter a number/)).toBeInTheDocument()
    await user.clear(details.getByLabelText('Points'))
    await user.type(details.getByLabelText('Points'), '5{Enter}')
    expect(course().points).toBe('5')
    await user.click(details.getByRole('button', { name: /Notes/ }))
    await user.keyboard('{Escape}')
    expect(details.queryByLabelText('Notes')).not.toBeInTheDocument()
    fireEvent.change(details.getByLabelText('Color'), { target: { value: '100' } })
    expect(course().color).toMatch(/^hsl\(100/)

    await user.click(details.getByRole('button', { name: 'Delete course' }))
    expect(semesterNow().courses).toHaveLength(2)
    const asking = within(await screen.findByRole('dialog'))
    await user.click(asking.getByRole('button', { name: 'Delete course' }))
    expect(semesterNow().courses).toHaveLength(1)
    await user.click(screen.getAllByRole('button', { name: 'Undo' }).at(-1)!)
    expect(semesterNow().courses).toHaveLength(2)
  })
})
