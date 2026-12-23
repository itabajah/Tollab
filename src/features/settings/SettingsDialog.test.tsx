import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SettingsDialog } from './SettingsDialog'
import { Providers } from '@/features/app/Providers'
import { courseSchema } from '@/domain/model'
import { createSession } from '@/store/session'
import { createMemoryStorage } from '@/services/storage/localStore'

const NOW = new Date('2026-07-04T12:00:00')

function setup(seed?: (session: ReturnType<typeof createSession>) => void) {
  const session = createSession({ storage: createMemoryStorage(), now: () => NOW })
  seed?.(session)
  const onOpenChange = vi.fn()
  const utils = render(
    <Providers session={session}>
      <SettingsDialog open onOpenChange={onOpenChange} />
    </Providers>,
  )
  return { session, onOpenChange, ...utils }
}

describe('SettingsDialog — Profile tab', () => {
  it('shows the active profile and creates a new one', async () => {
    const user = userEvent.setup()
    const { session } = setup()
    expect(screen.getByLabelText('Active profile')).toHaveDisplayValue('Default Profile')

    await user.click(screen.getByRole('button', { name: 'Add profile' }))
    await user.type(screen.getByLabelText('Profile name'), 'Second Degree')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    expect(session.profilesStore.getState().profiles.map((p) => p.name)).toContain('Second Degree')
  })

  it('renames the active profile', async () => {
    const user = userEvent.setup()
    const { session } = setup()
    await user.click(screen.getByRole('button', { name: 'Rename profile' }))
    const input = screen.getByLabelText('Profile name')
    await user.clear(input)
    await user.type(input, 'Main')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(session.profilesStore.getState().profiles[0]!.name).toBe('Main')
  })
})

describe('SettingsDialog — Backup', () => {
  const downloads = vi.fn<typeof URL.createObjectURL>(() => 'blob:x')
  beforeEach(() => {
    URL.createObjectURL = downloads
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    downloads.mockClear()
  })
  const lastFile = () => new File([downloads.mock.lastCall![0] as Blob], 'backup.json')

  it('saves every profile to one file, and opens it in another browser', async () => {
    const user = userEvent.setup()
    const first = setup((s) => {
      s.appStore.getState().addSemester('Spring 2026')
      s.createProfile('Second')
    })
    await user.click(screen.getByRole('button', { name: 'Back up everything' }))
    expect(screen.getByText(/Saved 2 profiles/)).toBeInTheDocument()
    first.unmount()

    const { session } = setup()
    await user.upload(screen.getByLabelText('Backup file'), lastFile())
    expect(await screen.findByText(/Restored .*Default Profile.*Second/)).toBeInTheDocument()
    expect(session.profilesStore.getState().profiles).toHaveLength(2)
    await user.upload(screen.getByLabelText('Backup file'), lastFile())
    expect(await screen.findByText(/Nothing to restore.*Already here/)).toBeInTheDocument()
  })

  it('offers a backup before a profile is deleted, which brings it back', async () => {
    const user = userEvent.setup()
    const { session } = setup((s) => s.appStore.getState().addSemester('Spring 2026'))
    await user.click(screen.getByRole('button', { name: 'Delete this profile' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete this profile?' })
    expect(dialog).toHaveTextContent('1 semester and 0 courses')
    await user.click(within(dialog).getByRole('button', { name: 'Save a backup' }))
    await user.click(within(dialog).getByRole('button', { name: 'Delete profile' }))
    expect(session.appStore.getState().data.semesters).toEqual([])

    await user.upload(screen.getByLabelText('Backup file'), lastFile())
    await screen.findByText(/Restored/)
    expect(session.appStore.getState().data.semesters[0]?.name).toBe('Spring 2026')
  })

  it('still opens a file with one profile', async () => {
    const user = userEvent.setup()
    const { session } = setup()
    const data = { semesters: [{ id: 's', name: 'Winter' }], settings: {}, lastModified: '' }
    const old = { format: 'tollab', version: 3, profile: { name: 'Old' }, data }
    await user.upload(
      screen.getByLabelText('Backup file'),
      new File([JSON.stringify(old)], 'old.json'),
    )
    expect(await screen.findByText(/Restored .*Old/)).toBeInTheDocument()
    expect(session.appStore.getState().data.semesters[0]?.name).toBe('Winter')
  })

  it('says so when the file is something else', async () => {
    const user = userEvent.setup()
    setup()
    await user.upload(screen.getByLabelText('Backup file'), new File(['hello'], 'x.json'))
    expect(await screen.findByText('This is not a Tollab backup.')).toBeInTheDocument()
  })
})

describe('SettingsDialog — Appearance tab', () => {
  const colors = (session: ReturnType<typeof createSession>) =>
    session.appStore.getState().data.semesters[0]!.courses.map((c) => c.color)

  it('recolors the courses at once, and gives the old colors back', async () => {
    const user = userEvent.setup()
    const { session } = setup((s) => {
      const app = s.appStore.getState()
      app.addSemester('Spring 2026')
      app.addCourse(courseSchema.parse({ id: 'a', name: 'Algebra', color: 'hsl(123, 45%, 50%)' }))
    })
    await user.click(screen.getByRole('tab', { name: 'Appearance' }))
    await user.click(screen.getByRole('radio', { name: 'Gray' }))
    expect(session.appStore.getState().data.settings.colorTheme).toBe('mono')
    expect(colors(session)).toEqual(['hsl(0, 0%, 50%)'])

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(session.appStore.getState().data.settings.colorTheme).toBe('colorful')
    expect(colors(session)).toEqual(['hsl(123, 45%, 50%)'])
  })

  it('asks for a main color only for similar colors', async () => {
    const user = userEvent.setup()
    const { session } = setup()
    await user.click(screen.getByRole('tab', { name: 'Appearance' }))
    expect(screen.queryByRole('group', { name: 'Main color' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Similar colors' }))
    expect(screen.getByRole('radio', { name: 'Blue' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Green' }))
    expect(session.appStore.getState().data.settings.baseColorHue).toBe(110)
  })

  it('keeps a color picked with the slider of an older version', async () => {
    const user = userEvent.setup()
    setup((s) => s.appStore.getState().applyColorTheme('single', 213))
    await user.click(screen.getByRole('tab', { name: 'Appearance' }))
    expect(screen.getByRole('radio', { name: 'Your color' })).toBeChecked()
  })
})

describe('SettingsDialog — Import tab', () => {
  it('shows the schedule import and course detail controls', async () => {
    const user = userEvent.setup()
    setup((s) => s.appStore.getState().addSemester('Spring 2026'))
    await user.click(screen.getByRole('tab', { name: 'Import' }))
    expect(screen.getByLabelText(/cheesefork.*link/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import from link/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /look for updates/i })).toBeInTheDocument()
  })

  it('reveals the multi-semester range controls when batch is enabled', async () => {
    const user = userEvent.setup()
    setup((s) => s.appStore.getState().addSemester('Spring 2026'))
    await user.click(screen.getByRole('tab', { name: 'Import' }))

    // Hidden until the batch toggle is checked.
    expect(screen.queryByLabelText('Start season')).not.toBeInTheDocument()
    await user.click(screen.getByLabelText(/import several semesters/i))

    expect(screen.getByLabelText('Start season')).toBeInTheDocument()
    expect(screen.getByLabelText('End season')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import these semesters/i })).toBeInTheDocument()
  })

  it('lets you fetch a schedule before any semester exists (no gate)', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('tab', { name: 'Import' }))
    // No "create a semester first" gate — the ICS import is available immediately
    // and creates the semester from the link.
    expect(screen.queryByText(/create a semester first/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import from link/i })).toBeInTheDocument()
    // Catalog enrichment needs courses to enrich, so it stays hidden until a semester exists.
    expect(screen.queryByRole('button', { name: /look for updates/i })).not.toBeInTheDocument()
  })
})

describe('SettingsDialog — Week tab', () => {
  const week = (session: ReturnType<typeof createSession>) =>
    session.appStore.getState().data.semesters[0]!.calendarSettings

  it('saves hours and days as soon as they are picked', async () => {
    const user = userEvent.setup()
    const { session } = setup((s) => s.appStore.getState().addSemester('Spring 2026'))
    await user.click(screen.getByRole('tab', { name: 'Week' }))

    await user.selectOptions(screen.getByLabelText('Day starts at'), '09:00')
    expect(week(session).startHour).toBe(9)
    await user.click(screen.getByRole('checkbox', { name: 'Sat' }))
    await user.click(screen.getByRole('checkbox', { name: 'Sun' }))
    expect(week(session).visibleDays).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('offers no end before the start', async () => {
    const user = userEvent.setup()
    setup((s) => s.appStore.getState().addSemester('Spring 2026'))
    await user.click(screen.getByRole('tab', { name: 'Week' }))
    await user.selectOptions(screen.getByLabelText('Day starts at'), '18:00')
    const ends = within(screen.getByLabelText('Day ends at')).getAllByRole('option')
    expect(ends.map((o) => o.textContent)).toEqual([
      '19:00',
      '20:00',
      '21:00',
      '22:00',
      '23:00',
      '24:00',
    ])
  })

  it('keeps the last day', async () => {
    const user = userEvent.setup()
    const { session } = setup((s) => s.appStore.getState().addSemester('Spring 2026'))
    await user.click(screen.getByRole('tab', { name: 'Week' }))
    for (const label of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']) {
      await user.click(screen.getByRole('checkbox', { name: label }))
    }
    expect(week(session).visibleDays).toEqual([5])
    expect(screen.getByRole('checkbox', { name: 'Fri' })).toBeDisabled()
  })

  it('shows a hint when no semester exists', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('tab', { name: 'Week' }))
    expect(screen.getByText(/add a semester first/i)).toBeInTheDocument()
  })
})
