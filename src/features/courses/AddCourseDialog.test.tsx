import { screen, waitFor, within } from '@testing-library/react'
import catalogRaw from '@/services/importers/__fixtures__/catalog-2026-200.json?raw'
import { renderApp, winter } from '../../../tests/renderApp'

const dates = { '202601': { startDate: '2026-10-25', endDate: '2027-01-28', daysOff: [] } }
const online = (async (url: RequestInfo | URL) => {
  const address = String(url)
  if (address.endsWith('courses_2026_200.json')) return new Response(catalogRaw)
  if (address.endsWith('latest.json')) return new Response(JSON.stringify(dates))
  return new Response('', { status: 404 })
}) as typeof fetch

async function search(text: string, options: Parameters<typeof renderApp>[0] = {}) {
  const app = renderApp({ address: '#/courses', fetch: online, ...options })
  await app.user.click(screen.getByRole('button', { name: 'Add a course' }))
  await screen.findByText(/to find it in the Technion catalog/)
  await app.user.type(screen.getByLabelText('Course name'), text)
  return app
}

describe('adding a course from the catalog', () => {
  it('adds it with its exams, midterms and the classes of one group', async () => {
    const { user, semesterNow } = await search('אלגוריתמים')
    await user.click(screen.getByRole('button', { name: /אלגוריתמים 1/ }))
    expect(screen.getByRole('button', { name: 'Add course' })).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: /Group 12/ }))
    await user.click(screen.getByRole('button', { name: 'Add course' }))
    await screen.findByRole('heading', { level: 1, name: 'אלגוריתמים 1' })
    const course = semesterNow().courses.at(-1)!
    expect(course).toMatchObject({ number: '02340247', exams: { moedA: '2027-02-07' } })
    expect(course.midterms).toHaveLength(2)
    expect(new Set(course.schedule.map((s) => s.group))).toEqual(new Set(['12']))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(semesterNow().courses).toHaveLength(2)
  })

  it('finds by number, and can leave the group for later', async () => {
    const { user, semesterNow } = await search('0234024')
    const list = within(screen.getByRole('region', { name: 'From the Technion catalog' }))
    await user.click(list.getByRole('button'))
    await user.click(screen.getByRole('radio', { name: 'I don’t know yet' }))
    await user.click(screen.getByRole('button', { name: 'Add course' }))
    await waitFor(() => expect(semesterNow().courses).toHaveLength(3))
    expect(semesterNow().courses.at(-1)!.schedule).toEqual([])
  })

  it('fills in the class dates of a semester that has none', async () => {
    const { user, semesterNow } = await search('02340247', {
      semester: winter({ startDate: '', endDate: '', courses: [] }),
    })
    await user.click(screen.getByRole('button', { name: /02340247/ }))
    await user.click(screen.getByRole('radio', { name: /Group 11/ }))
    await user.click(screen.getByRole('button', { name: 'Add course' }))
    await waitFor(() => expect(semesterNow().startDate).toBe('2026-10-25'))
  })

  it('warns when the only exam date is for some students', async () => {
    const raw = catalogRaw.replaceAll('18-02-2027\\n', '')
    expect(raw).not.toBe(catalogRaw)
    const { user } = await search('00340054', { fetch: (async () => new Response(raw)) as never })
    await user.click(screen.getByRole('button', { name: /00340054/ }))
    expect(screen.getByText(/only for some students/)).toBeInTheDocument()
  })

  it('still takes a course by hand when the catalog can’t be had', async () => {
    const { user, semesterNow } = renderApp({ address: '#/courses' })
    await user.click(screen.getByRole('button', { name: 'Add a course' }))
    await screen.findByText(/You can add it by hand/)
    await user.type(screen.getByLabelText('Course name'), 'Physics{Enter}')
    expect(semesterNow().courses.at(-1)!.name).toBe('Physics')
  })
})
