import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { renderApp, winter } from '../tests/renderApp'

describe('App', () => {
  it('starts empty, then opens the new semester', async () => {
    const { user, session } = renderApp({ semester: null })
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start empty' }))
    expect(screen.getByLabelText('Semester name')).toHaveValue('Winter 2026-2027')
    await user.click(screen.getByRole('button', { name: 'Add semester' }))

    expect(session.appStore.getState().data.semesters).toHaveLength(1)
    expect(await screen.findByRole('heading', { name: 'No courses yet' })).toBeInTheDocument()
  })

  it('names and checks a semester of one’s own', async () => {
    const { user, session } = renderApp({ address: '#/semester' })
    await user.click(screen.getByRole('button', { name: /Winter 2026-2027/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Add a semester' }))
    await user.selectOptions(screen.getByLabelText('Semester name'), 'custom')
    await user.click(screen.getByRole('button', { name: 'Add semester' }))
    expect(screen.getByText('Semester name is required')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Custom name'), 'Exchange')
    await user.click(screen.getByRole('button', { name: 'Add semester' }))
    expect(session.appStore.getState().data.semesters.map((s) => s.name)).toContain('Exchange')
  })

  it('offers the Cheesefork import on the first visit', async () => {
    const { user } = renderApp({ semester: null })
    await user.click(screen.getByRole('button', { name: 'Import from Cheesefork' }))
    expect(await screen.findByRole('button', { name: 'Open Cheesefork file' })).toBeInTheDocument()
  })

  it('moves between the places', async () => {
    const { open } = renderApp()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
    for (const [address, title] of [
      ['#/week', 'Week 9'],
      ['#/semester', 'Semester'],
      ['#/exams', 'Exams'],
      ['#/courses', 'Courses'],
    ] as const) {
      await open(address)
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    }
    expect(within(nav).getByRole('link', { name: 'Courses' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('gives the exams a place of their own in a wide window, and a switch on a phone', async () => {
    renderApp({ wide: true })
    const nav = () => within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav().getByRole('link', { name: 'Exams' })).toHaveAttribute('href', '#/exams')
    expect(nav().getByRole('link', { name: 'Semester' })).toBeInTheDocument()
    cleanup()

    const { user, open } = renderApp({ address: '#/semester' })
    expect(nav().queryByRole('link', { name: 'Exams' })).not.toBeInTheDocument()
    const views = within(screen.getByRole('navigation', { name: 'Semester views' }))
    await user.click(views.getByRole('link', { name: 'Exam roadmap' }))
    await open('#/exams')
    expect(nav().getByRole('link', { name: 'Exams' })).toHaveAttribute('aria-current', 'page')
  })

  it('leads a phone to the exams from two weeks before the first', () => {
    renderApp({ now: '2027-01-24T10:00' })
    const nav = () => within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav().getByRole('link', { name: 'Exams' })).toBeInTheDocument()
    expect(nav().queryByRole('link', { name: 'Semester' })).not.toBeInTheDocument()
    cleanup()
    renderApp({ now: '2027-01-23T10:00' })
    expect(nav().getByRole('link', { name: 'Semester' })).toBeInTheDocument()
  })

  it('lists the courses beside the page in a wide window', () => {
    renderApp({ wide: true })
    const nav = screen.getByRole('navigation', { name: 'Courses' })
    expect(within(nav).getByRole('link', { name: 'Algebra' })).toHaveAttribute(
      'href',
      '#/course/algebra',
    )
  })

  it('shrinks the side menu, keeps every link in it, and remembers that', async () => {
    const { user, session } = renderApp({ wide: true })
    const before = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    await user.click(screen.getByRole('button', { name: 'Minimize menu' }))
    expect(session.sideMenu.getState().small).toBe(true)
    const after = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(new Set(after)).toEqual(new Set(before))

    const algebra = within(screen.getByRole('navigation', { name: 'Courses' })).getByRole('link', {
      name: 'Algebra',
    })
    await user.hover(algebra)
    expect(screen.getAllByText('Algebra', { selector: 'aside > span *' })).toHaveLength(1)

    expect(screen.getByRole('button', { name: 'Expand menu' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Expand menu' }))
    expect(session.sideMenu.getState().small).toBe(false)
  })

  it('switches the theme in the settings', async () => {
    const { user, session } = renderApp()
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    await user.click(await screen.findByRole('tab', { name: 'Appearance' }))
    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(session.appStore.getState().data.settings.theme).toBe('dark')
  })

  it('follows the device until a theme is picked', async () => {
    const { user } = renderApp({ deviceDark: true })
    expect(document.documentElement.dataset.theme).toBe('dark')
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    await user.click(await screen.findByRole('tab', { name: 'Appearance' }))
    expect(screen.getByRole('radio', { name: 'Same as device' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    await user.click(screen.getByRole('radio', { name: 'Same as device' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('edits the dates of the semester, and deletes it with an undo', async () => {
    const { user, session, semesterNow } = renderApp({ address: '#/semester' })
    const openDialog = async () => {
      await user.click(screen.getByRole('button', { name: /Winter 2026-2027/ }))
      await user.click(await screen.findByRole('menuitem', { name: 'Edit name and dates' }))
    }
    await openDialog()
    const last = screen.getByLabelText('Last day of classes')
    await user.clear(last)
    await user.type(last, '2026-10-01')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('This is before the first day')).toBeInTheDocument()
    await user.clear(last)
    await user.type(last, '2027-01-20')
    // Picked but not added with the button, which still counts.
    await user.type(screen.getByLabelText('Days without classes'), '2026-12-10')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(semesterNow()).toMatchObject({ endDate: '2027-01-20', daysOff: ['2026-12-10'] })

    await openDialog()
    const asked = async () => {
      await user.click(screen.getByRole('button', { name: 'Delete semester' }))
      return within(await screen.findByRole('dialog', { name: 'Delete Winter 2026-2027?' }))
    }
    await user.click((await asked()).getByRole('button', { name: 'Cancel' }))
    expect(session.appStore.getState().data.semesters).toHaveLength(1)
    await user.click((await asked()).getByRole('button', { name: 'Delete semester' }))
    expect(session.appStore.getState().data.semesters).toHaveLength(0)
    expect(screen.queryByText(/deleted in another place/)).not.toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Undo' }).at(-1)!)
    expect(semesterNow().courses).toHaveLength(2)
  })

  it('deletes one semester, however often the button is clicked', async () => {
    const { user, session } = renderApp({ address: '#/semester' })
    const { data, setData } = session.appStore.getState()
    act(() =>
      setData({
        ...data,
        semesters: [...data.semesters, winter({ id: 's2', name: 'Spring 2026' })],
      }),
    )
    await user.click(screen.getByRole('button', { name: /Winter 2026-2027/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit name and dates' }))
    await user.dblClick(screen.getByRole('button', { name: 'Delete semester' }))
    expect(session.appStore.getState().data.semesters).toHaveLength(2)
    // The second click was beside the question, which closed it.
    await user.click(screen.getByRole('button', { name: 'Delete semester' }))
    const asking = within(await screen.findByRole('dialog', { name: 'Delete Winter 2026-2027?' }))
    await user.dblClick(asking.getByRole('button', { name: 'Delete semester' }))
    expect(session.appStore.getState().data.semesters.map((s) => s.id)).toEqual(['s2'])
  })

  it('closes the window of a semester that is deleted elsewhere', async () => {
    const { user, session } = renderApp({ address: '#/semester' })
    const { data, setData } = session.appStore.getState()
    const other = winter({ id: 's2', name: 'Spring 2026' })
    act(() => setData({ ...data, semesters: [...data.semesters, other] }))
    await user.click(screen.getByRole('button', { name: /Winter 2026-2027/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit name and dates' }))
    await user.type(screen.getByLabelText('Name'), ' x')
    act(() => setData({ ...data, semesters: [other] }))
    expect(await screen.findByText(/deleted in another place/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(session.appStore.getState().data.semesters).toEqual([other])
  })

  it('leaves the open course when the semester changes', async () => {
    const { user, session } = renderApp({ address: '#/semester' })
    const { data, setData } = session.appStore.getState()
    setData({ ...data, semesters: [...data.semesters, winter({ id: 's2', name: 'Spring 2026' })] })
    await user.click(screen.getByRole('button', { name: /Winter 2026-2027/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Spring 2026' }))
    expect(session.appStore.getState().currentSemesterId).toBe('s2')
  })
})

describe('the Import screen', () => {
  const calendar = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'SUMMARY:הרצאה 10 - פיסיקה 1',
    'DTSTART:20261104T103000',
    'DTEND:20261104T123000',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  it('offers every source, and more than one semester by link', async () => {
    const { user } = renderApp({ address: '#/courses' })
    expect(screen.getByRole('link', { name: 'Import' })).toHaveAttribute('href', '#/import')
    await act(async () => {
      window.location.hash = '#/import'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    for (const name of ['Cheesefork', 'Technion catalog', 'Moodle'])
      expect(screen.getByRole('region', { name })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'I have a link instead' }))
    await user.click(screen.getByRole('button', { name: 'Import from link' }))
    expect(screen.getByText('Paste a Cheesefork calendar link first.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Start season')).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Import several semesters' }))
    expect(screen.getByLabelText('Start season')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import these semesters' })).toBeInTheDocument()
  })

  it('starts with the schedule alone, and shows Today once it is in', async () => {
    const { user, semesterNow } = renderApp({ semester: null, address: '#/import' })
    expect(screen.queryByRole('region', { name: 'Moodle' })).not.toBeInTheDocument()
    await user.upload(
      screen.getByLabelText('Cheesefork calendar file'),
      new File([calendar], 'winter.ics'),
    )
    await user.click(await screen.findByRole('button', { name: 'Import' }))
    expect(semesterNow().courses).toHaveLength(1)
    await waitFor(() => expect(window.location.hash).toBe('#/'))
    expect(screen.getByText(/1 new and 0 changed courses/)).toBeInTheDocument()
  })
})
