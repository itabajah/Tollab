import { render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { useHighlight } from './useHighlight'

function Row({ active }: { active: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useHighlight(ref, active)
  return <p ref={ref}>Sheet 9</p>
}

afterEach(() => {
  vi.useRealTimers()
})

it('marks the element a link points at, for a moment', () => {
  vi.useFakeTimers()
  const { rerender } = render(<Row active={false} />)
  expect(screen.getByText('Sheet 9')).not.toHaveAttribute('data-highlight')
  rerender(<Row active />)
  expect(screen.getByText('Sheet 9')).toHaveAttribute('data-highlight')
  vi.advanceTimersByTime(1500)
  expect(screen.getByText('Sheet 9')).not.toHaveAttribute('data-highlight')
})
