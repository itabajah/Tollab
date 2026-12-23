/** Matches while the device or browser is set to dark mode. */
export const DEVICE_DARK_QUERY = '(prefers-color-scheme: dark)'

/** The theme to show: the device's own, or the one picked by hand. */
export function shownTheme(
  settings: { theme: 'light' | 'dark'; themeFromDevice: boolean },
  deviceIsDark: boolean,
): 'light' | 'dark' {
  if (!settings.themeFromDevice) return settings.theme
  return deviceIsDark ? 'dark' : 'light'
}
