import { act, render, screen } from '@testing-library/react'
import { NowProvider, useNow } from './useNow'

const Clock = () => <p>{useNow().getMinutes()}</p>

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T10:05') })
})
afterEach(() => {
  vi.useRealTimers()
})

it('ticks once a minute', () => {
  render(
    <NowProvider>
      <Clock />
    </NowProvider>,
  )
  expect(screen.getByText('5')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(60_000))
  expect(screen.getByText('6')).toBeInTheDocument()
})

it('is right at once when the app comes back from the background', () => {
  render(
    <NowProvider>
      <Clock />
    </NowProvider>,
  )
  vi.setSystemTime(new Date('2026-12-23T10:40')) // the interval did not run meanwhile
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(screen.getByText('40')).toBeInTheDocument()
})
