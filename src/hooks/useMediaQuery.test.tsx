import { act, render, screen } from '@testing-library/react'
import { useMediaQuery } from './useMediaQuery'

const Layout = () => <p>{useMediaQuery('(min-width: 900px)') ? 'sidebar' : 'tabs'}</p>

afterEach(() => {
  vi.unstubAllGlobals()
})

it('follows the window when it is resized', () => {
  const listeners = new Set<() => void>()
  let matches = false
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return matches
    },
    addEventListener: (_: string, onChange: () => void) => listeners.add(onChange),
    removeEventListener: (_: string, onChange: () => void) => listeners.delete(onChange),
  }))
  const { unmount } = render(<Layout />)
  expect(screen.getByText('tabs')).toBeInTheDocument()
  matches = true
  act(() => listeners.forEach((onChange) => onChange()))
  expect(screen.getByText('sidebar')).toBeInTheDocument()
  unmount()
  expect(listeners.size).toBe(0)
})
