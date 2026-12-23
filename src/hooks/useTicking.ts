import { useCallback, useState } from 'react'
import { flushSync } from 'react-dom'

/**
 * Shows a row as ticked just before the edit that may take it off the list, so
 * the row that fades out carries its tick. The edit itself is not delayed.
 */
export function useTicking(): [ticking: boolean, tick: (edit: () => void) => void] {
  const [ticking, setTicking] = useState(false)
  const tick = useCallback((edit: () => void) => {
    flushSync(() => setTicking(true))
    edit()
    setTicking(false)
  }, [])
  return [ticking, tick]
}
