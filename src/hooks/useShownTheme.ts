import { DEVICE_DARK_QUERY, shownTheme } from '@/lib/theme'
import { useAppState } from './session'
import { useMediaQuery } from './useMediaQuery'

/** The theme on screen now, picked by hand or taken from the device. */
export function useShownTheme(): 'light' | 'dark' {
  const deviceIsDark = useMediaQuery(DEVICE_DARK_QUERY)
  return useAppState((s) => shownTheme(s.data.settings, deviceIsDark))
}
