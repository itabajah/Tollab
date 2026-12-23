import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportPage } from './ImportPage'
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
      <ImportPage />
    </Providers>,
  )
  return session
}

async function startFetch(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'I have a link instead' }))
  const link = screen.getByLabelText('Cheesefork calendar link')
  await user.clear(link)
  await user.type(link, 'https://cheesefork.cf/spring-2026.ics')
  await user.click(screen.getByRole('button', { name: 'Import from link' }))
}

const courseNames = (session: ReturnType<typeof setup>) =>
  session.appStore.getState().data.semesters.flatMap((s) => s.courses.map((c) => c.name))

const PREVIEW = { name: 'Check what was found' }
const preview = () => screen.findByRole('dialog', PREVIEW)
const confirm = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Import' }))
const openCalendar = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.upload(
    screen.getByLabelText('Cheesefork calendar file'),
    new File([text], 'winter.ics'),
  )
  return preview()
}

const PHYSICS = ics(['הרצאה 10 - פיסיקה 1', '20260315', '1030', '1230'])

describe('ImportPage — preview', () => {
  it('saves nothing until the user confirms', async () => {
    const user = userEvent.setup()
    const session = setup()
    await stubFetch(PHYSICS)()
    await startFetch(user)

    const dialog = await preview()
    expect(dialog).toHaveTextContent(/פיסיקה 1/)
    expect(dialog).toHaveTextContent(/Sun 10:30 to 12:30/)
    expect(courseNames(session)).toEqual([])

    await confirm(user)
    expect(await screen.findByText(/Imported .*Spring 2026.*1 new/)).toBeInTheDocument()
    expect(courseNames(session)).toEqual(['פיסיקה 1'])
  })

  it('changes nothing when cancelled', async () => {
    const user = userEvent.setup()
    const session = setup()
    await stubFetch('')()
    await openCalendar(user, PHYSICS)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText(/Nothing was changed/)).toBeInTheDocument()
    expect(courseNames(session)).toEqual([])
  })

  it('opens a file, and leaves out the courses that are unchecked', async () => {
    const user = userEvent.setup()
    const session = setup()
    await stubFetch('')()
    const dialog = await openCalendar(
      user,
      ics(
        ['הרצאה 10 - פיסיקה 1', '20260315', '1030', '1230'],
        ['הרצאה 10 - כימיה', '20260316', '1030', '1230'],
        ['עבודה', '20260317', '1700', '2100'],
      ),
    )
    expect(within(dialog).getByRole('checkbox', { name: /עבודה/ })).not.toBeChecked()
    await user.click(within(dialog).getByRole('checkbox', { name: /כימיה/ }))
    await confirm(user)
    await waitFor(() => expect(courseNames(session)).toEqual(['פיסיקה 1']))
  })

  it('asks which course it is when several share the name', async () => {
    const user = userEvent.setup()
    const session = setup()
    const os = (number: string, faculty: string) => ({
      'מספר מקצוע': number,
      'שם מקצוע': 'מערכות הפעלה',
      פקולטה: faculty,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('courses_2025_201')
          ? new Response(JSON.stringify([os('01040823', 'מתמטיקה'), os('02340123', 'מדעי המחשב')]))
          : new Response('', { status: 404 }),
      ),
    )
    await openCalendar(user, ics(['הרצאה 10 - מערכות הפעלה', '20260315', '1030', '1230']))
    await user.selectOptions(screen.getByLabelText(/Which one is it/), '02340123')
    await confirm(user)
    await waitFor(() =>
      expect(session.appStore.getState().data.semesters[0]?.courses[0]?.number).toBe('02340123'),
    )
  })

  it('can put the import into another semester', async () => {
    const user = userEvent.setup()
    const session = setup()
    act(() => void session.appStore.getState().addSemester('Exchange'))
    await stubFetch('')()
    await openCalendar(user, PHYSICS.replace('BEGIN:VEVENT', 'NAME:אביב 2026\r\nBEGIN:VEVENT'))
    expect(screen.getByLabelText('Import into')).toHaveDisplayValue('Spring 2026')
    await user.selectOptions(screen.getByLabelText('Import into'), 'Exchange')
    await confirm(user)
    await waitFor(() => expect(courseNames(session)).toEqual(['פיסיקה 1']))
    const { semesters } = session.appStore.getState().data
    expect(semesters.find((s) => s.name === 'Exchange')?.courses).toHaveLength(1)
  })

  it('says so when the file is not a calendar', async () => {
    const user = userEvent.setup()
    setup()
    await user.upload(
      screen.getByLabelText('Cheesefork calendar file'),
      new File(['hello'], 'x.ics'),
    )
    expect(await screen.findByText('This is not a calendar file.')).toBeInTheDocument()
  })
})

describe('ImportPage — while an import is running', () => {
  it('finishes in the profile it was started in', async () => {
    const user = userEvent.setup()
    const release = stubFetch(PHYSICS)
    const session = setup()
    const firstId = session.profilesStore.getState().activeProfileId

    await startFetch(user)
    act(() => void session.createProfile('Second'))
    await release()

    expect(await screen.findByText(/Go back to the profile .*Default Profile/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog', PREVIEW)).toBeNull()
    act(() => session.switchProfile(firstId))
    await preview()
    await confirm(user)
    await waitFor(() => expect(courseNames(session)).toEqual(['פיסיקה 1']))
  })

  it('says so when that profile was deleted', async () => {
    const user = userEvent.setup()
    const release = stubFetch(PHYSICS)
    const session = setup()
    const firstId = session.profilesStore.getState().activeProfileId

    await startFetch(user)
    act(() => session.deleteProfile(firstId))
    await release()

    expect(await screen.findByText(/Nothing was imported/)).toBeInTheDocument()
    await waitFor(() => expect(courseNames(session)).toEqual([]))
  })
})

describe('ImportPage — importing again after a class moved', () => {
  it('shows the move and follows it', async () => {
    const user = userEvent.setup()
    const session = setup()
    await stubFetch('')()
    await openCalendar(user, PHYSICS)
    await confirm(user)
    const moved = ics(['הרצאה 10 - פיסיקה 1', '20260316', '0830', '1030'])
    expect(await openCalendar(user, moved)).toHaveTextContent(
      /Change .*Mon 08:30 to 10:30.*was Sun 10:30 to 12:30/,
    )
    await confirm(user)
    await waitFor(() =>
      expect(
        session.appStore.getState().data.semesters[0]!.courses[0]!.schedule.map((s) => s.start),
      ).toEqual(['08:30']),
    )
  })
})
