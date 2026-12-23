import { screen, within } from '@testing-library/react'
import { STORAGE_KEYS } from '@/services/storage/keys'
import { renderApp } from '../../../tests/renderApp'

it('switches the whole app to the chosen language and turns the page around', async () => {
  const { user, session } = renderApp({ wide: true })
  await user.click(screen.getByRole('button', { name: 'Settings' }))
  await user.click(screen.getByRole('tab', { name: 'Appearance' }))
  await user.click(screen.getByRole('radio', { name: 'עברית' }))

  const settings = await screen.findByRole('dialog', { name: 'הגדרות' })
  expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  expect(document.documentElement).toHaveAttribute('lang', 'he')
  expect(session.language.getState().language).toBe('he')
  expect(STORAGE_KEYS.LANGUAGE).toMatch(/^tollab/)

  await user.click(within(settings).getByRole('radio', { name: 'العربية' }))
  expect(await screen.findByRole('dialog', { name: 'الإعدادات' })).toBeInTheDocument()

  await user.click(screen.getByRole('radio', { name: 'English' }))
  expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeInTheDocument()
  expect(document.documentElement).toHaveAttribute('dir', 'ltr')
})

it('offers the languages before there is a semester', async () => {
  const { user } = renderApp({ semester: null })
  await user.click(screen.getByRole('button', { name: 'العربية' }))
  expect(await screen.findByRole('button', { name: 'البدء من الصفر' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'English' }))
  expect(await screen.findByRole('button', { name: 'Start empty' })).toBeInTheDocument()
})

it('shows names Tollab gave in the chosen language, and typed ones as they are', async () => {
  const { open } = renderApp({ language: 'he', wide: true })
  expect(screen.getAllByText(/חורף/).length).toBeGreaterThan(0)
  await open('#/course/calc')
  expect(screen.getByRole('heading', { level: 1, name: 'חשבון 1מ׳' })).toBeInTheDocument()
  expect(screen.getAllByText(/מועד א׳/).length).toBeGreaterThan(0)
})

it('says so when a language cannot be loaded, and stays in the one it has', async () => {
  const { user, session } = renderApp({ semester: null })
  session.language.setState({ choose: () => Promise.resolve(false) })
  await user.click(screen.getByRole('button', { name: 'עברית' }))
  expect(await screen.findByText(/Couldn’t load this language/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Start empty' })).toBeInTheDocument()
})
