import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FetchDataTab } from './FetchDataTab'
import { Providers } from '@/features/app/Providers'
import { createSession } from '@/store/session'
import { createMemoryStorage } from '@/services/storage/localStore'

const NOW = new Date('2026-07-04T12:00:00')

const ics = (...events: Array<[summary: string, day: string, from: string, to: string]>) =>
  [
    'BEGIN:VCALENDAR',
    ...events.flatMap(([summary, day, from, to]) => [
      'BEGIN:VEVENT',
      `SUMMARY:${summary}`,
      `DTSTART:${day}T${from}00`,
      `DTEND:${day}T${to}00`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\r\n')

/** Answers calendar links with `body` once `release` is called; the catalog is unreachable. */
function stubFetch(body: string) {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('githubusercontent')) return new Response('', { status: 404 })
      await released
      return new Response(body, { status: 200 })
    }),
  )
  return () => act(async () => release())
}

afterEach(() => vi.unstubAllGlobals())

function setup() {
  const session = createSession({ storage: createMemoryStorage(), now: () => NOW })
  session.appStore.getState().addSemester('Spring 2026')
  render(
    <Providers session={session}>
      <FetchDataTab />
    </Providers>,
  )
  return session
}

async function startFetch(user: ReturnType<typeof userEvent.setup>) {
  const link = screen.getByLabelText(/cheesefork.*link/i)
  await user.clear(link)
  await user.type(link, 'https://cheesefork.cf/spring-2026.ics')
  await user.click(screen.getByRole('button', { name: 'Fetch Schedule' }))
}

const courseNames = (session: ReturnType<typeof setup>) =>
  session.appStore.getState().data.semesters.flatMap((s) => s.courses.map((c) => c.name))

describe('FetchDataTab — while an import is running', () => {
  it('finishes into the profile it was started in', async () => {
    const user = userEvent.setup()
    const release = stubFetch(ics(['הרצאה - פיסיקה 1', '20260315', '1030', '1230']))
    const session = setup()
    const firstId = session.profilesStore.getState().activeProfileId

    await startFetch(user)
    act(() => void session.createProfile('Second'))
    await release()

    expect(await screen.findByText(/Imported 1 new.* into .*Default Profile/)).toBeInTheDocument()
    expect(session.appStore.getState().data.semesters).toEqual([])
    act(() => session.switchProfile(firstId))
    expect(courseNames(session)).toEqual(['פיסיקה 1'])
  })

  it('says so when that profile was deleted', async () => {
    const user = userEvent.setup()
    const release = stubFetch(ics(['הרצאה - פיסיקה 1', '20260315', '1030', '1230']))
    const session = setup()
    const firstId = session.profilesStore.getState().activeProfileId

    await startFetch(user)
    act(() => session.deleteProfile(firstId))
    await release()

    expect(await screen.findByText(/Nothing was imported/)).toBeInTheDocument()
    await waitFor(() => expect(courseNames(session)).toEqual([]))
  })
})

describe('FetchDataTab — importing again after a class moved', () => {
  const importMoved = async () => {
    const user = userEvent.setup()
    const session = setup()
    await stubFetch(ics(['הרצאה - פיסיקה 1', '20260315', '1030', '1230']))()
    await startFetch(user)
    await screen.findByText(/Imported 1 new/)
    await stubFetch(ics(['הרצאה - פיסיקה 1', '20260316', '0830', '1030']))()
    await startFetch(user)
    const dialog = await screen.findByRole('dialog', { name: 'Remove Old Class Times?' })
    expect(dialog).toHaveTextContent(/Sun 10:30–12:30/)
    const times = () =>
      session.appStore.getState().data.semesters[0]!.courses[0]!.schedule.map((s) => s.start)
    return { user, times }
  }

  it('removes the old time when asked to', async () => {
    const { user, times } = await importMoved()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(times()).toEqual(['08:30']))
  })

  it('keeps it otherwise', async () => {
    const { user, times } = await importMoved()
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(times()).toEqual(['10:30', '08:30'])
  })
})
