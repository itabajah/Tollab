import { screen } from '@testing-library/react'
import { renderApp } from '../../../tests/renderApp'

it.each([
  ['a phone', false],
  ['a computer', true],
])('switches the theme with one click on %s, and stops following the device', async (_, wide) => {
  const { user, session } = renderApp({ wide })
  const settings = () => session.appStore.getState().data.settings
  session.appStore.getState().updateSettings({ themeFromDevice: true })
  await user.click(await screen.findByRole('button', { name: 'Dark mode' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(settings()).toMatchObject({ theme: 'dark', themeFromDevice: false })
  await user.click(screen.getByRole('button', { name: 'Light mode' }))
  expect(document.documentElement.dataset.theme).toBe('light')
})
