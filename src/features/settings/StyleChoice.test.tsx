import { act, screen, within } from '@testing-library/react'
import { createMemoryStorage } from '@/services/storage/localStore'
import { STORAGE_KEYS } from '@/services/storage/keys'
import { createStyleStore } from '@/store/styleStore'
import { renderApp } from '../../../tests/renderApp'

const shown = () => document.documentElement.dataset.style

it('starts in the classic style, and switches the whole app to another one', async () => {
  const { user, session } = renderApp({ wide: true })
  expect(shown()).toBe('classic')
  const before = session.appStore.getState().data
  await user.click(screen.getByRole('button', { name: 'Settings' }))
  await user.click(screen.getByRole('tab', { name: 'Appearance' }))
  expect(screen.getByRole('radio', { name: 'Classic' })).toBeChecked()
  for (const [name, style] of [
    ['Petrol', 'petrol'],
    ['Pomegranate', 'pomegranate'],
    ['Tiles', 'tiles'],
    ['Blue ink', 'ink'],
    ['Lilac', 'lilac'],
    ['Classic', 'classic'],
  ] as const) {
    await user.click(screen.getByRole('radio', { name }))
    expect(shown()).toBe(style)
  }
  // It belongs to the device: nothing in the saved data changes.
  expect(session.appStore.getState().data).toBe(before)
})

it('remembers the style on this device, and ignores one it does not know', () => {
  const storage = createMemoryStorage()
  createStyleStore(storage).getState().choose('tiles')
  expect(createStyleStore(storage).getState().style).toBe('tiles')
  storage.setItem(STORAGE_KEYS.STYLE, 'neon')
  expect(createStyleStore(storage).getState().style).toBe('classic')
})

describe('the tiles style', () => {
  const links = () => new Set(screen.getAllByRole('link').map((link) => link.getAttribute('href')))

  it.each([true, false])('keeps every link and part of Today (wide: %s)', (wide) => {
    const { session } = renderApp({ wide })
    const before = links()
    const regions = screen.getAllByRole('region').map((region) => region.ariaLabel)
    act(() => session.style.getState().choose('tiles'))
    expect(screen.getByText('Next exam in')).toBeInTheDocument()
    for (const href of before) expect(links()).toContain(href)
    expect(screen.getAllByRole('region')).toHaveLength(regions.length)
    expect(screen.getByRole('link', { name: /Next exam in/ })).toHaveTextContent('46days')
    expect(screen.getByTestId('elapsed')).toHaveTextContent('1:30')
    expect(screen.getByText('1 h 30 min left')).toBeInTheDocument()
  })

  it('does not count down to the same exam twice', () => {
    const { session } = renderApp({ now: '2027-02-05T09:00' })
    act(() => session.style.getState().choose('tiles'))
    expect(screen.getByText('2 days left')).toBeInTheDocument()
    expect(screen.queryByText('Next exam in')).not.toBeInTheDocument()
  })

  it('starts with the small menu, which still opens and stays open', async () => {
    const { session, user } = renderApp({ wide: true })
    act(() => session.style.getState().choose('tiles'))
    await user.click(screen.getByRole('button', { name: 'Expand menu' }))
    expect(session.sideMenu.getState().small).toBe(false)
    const nav = within(screen.getByRole('navigation', { name: 'Courses' }))
    expect(nav.getByText('Algebra')).toBeVisible()
  })
})
