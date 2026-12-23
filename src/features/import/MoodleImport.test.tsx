import { screen, waitFor, within } from '@testing-library/react'
import fixture from '@/services/importers/__fixtures__/moodle.ics?raw'
import { courses, renderApp, winter } from '../../../tests/renderApp'

const semester = () => winter({ courses: [{ ...courses[0]!, number: '234247' }, courses[1]!] })

async function openFile(app: ReturnType<typeof renderApp>, text = fixture) {
  await app.user.click(screen.getAllByRole('button', { name: 'Add homework' })[0]!)
  await app.user.click(screen.getByRole('button', { name: 'Import from Moodle' }))
  await app.user.upload(
    screen.getByLabelText('Moodle calendar file'),
    new File([text], 'icalexport.ics'),
  )
}
const titles = (app: ReturnType<typeof renderApp>, course = 0) =>
  app.semesterNow().courses[course]!.homework.map((hw) => hw.title)

describe('MoodleImport', () => {
  it('adds what is ticked, can be undone, and adds nothing the second time', async () => {
    const app = renderApp({ semester: semester() })
    const before = titles(app)
    await openFile(app)
    expect(await screen.findByRole('checkbox', { name: /גיליון 9/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Sheet 8.*You already have/ })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Lab report/ })).toBeDisabled()
    expect(titles(app)).toEqual(before)

    await app.user.selectOptions(screen.getByRole('combobox', { name: /Physics lab/ }), 'Algebra')
    await app.user.click(screen.getByRole('checkbox', { name: /Quiz 2/ }))
    await app.user.click(screen.getByRole('button', { name: 'Add 3' }))
    expect(titles(app)).toEqual([...before, 'גיליון 9', 'Sheet 10'])
    expect(titles(app, 1)).toContain('Lab report')

    await openFile(app)
    expect(
      await screen.findByRole('checkbox', { name: /Quiz 2.*left out before/ }),
    ).not.toBeChecked()
    await app.user.click(screen.getByRole('button', { name: 'Done' }))
    expect(titles(app)).toHaveLength(before.length + 2)

    await app.user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(titles(app)).toEqual(before))
  })

  it('lets a wrongly recognized course be changed', async () => {
    const app = renderApp({ semester: semester() })
    await openFile(app)
    await app.user.click((await screen.findAllByRole('button', { name: 'Wrong course?' }))[0]!)
    await app.user.selectOptions(screen.getByLabelText(/02340247/), 'Algebra')
    await app.user.click(screen.getByRole('button', { name: /^Add \d/ }))
    expect(titles(app, 1)).toContain('Sheet 10')
  })

  it('keeps events that may not be homework out of the way', async () => {
    const app = renderApp({
      semester: winter({ courses: [{ ...courses[0]!, number: '02340123' }] }),
    })
    await openFile(app)
    await screen.findByRole('checkbox', { name: /תרגיל 4/ })
    expect(screen.queryByRole('checkbox', { name: /שעת קבלה/ })).toBeNull()
    expect(screen.getByText('Not listed: 1 opening time and 3 repeating meetings.')).toBeVisible()
    await app.user.click(screen.getAllByRole('button', { name: 'Show 1 other event' })[0]!)
    expect(screen.getByRole('checkbox', { name: /שעת קבלה/ })).not.toBeChecked()
  })

  it('changes nothing when cancelled', async () => {
    const app = renderApp({ semester: semester() })
    const before = app.semesterNow()
    await openFile(app)
    const preview = await screen.findByRole('dialog', { name: 'Homework from Moodle' })
    await app.user.click(within(preview).getByRole('button', { name: 'Cancel' }))
    expect(app.semesterNow()).toEqual(before)
  })

  it.each([
    ['hello', 'This is not a calendar file.'],
    ['BEGIN:VCALENDAR\r\nEND:VCALENDAR', 'This calendar file is not from Moodle.'],
    ['BEGIN:VCALENDAR\r\nPRODID:Moodle\r\nEND:VCALENDAR', /no deadlines in this file/],
  ])('explains a file it cannot use', async (text, message) => {
    const app = renderApp({ semester: semester() })
    await openFile(app, text)
    expect(await screen.findByText(message)).toBeInTheDocument()
  })
})
