import { expect, test } from '@playwright/test'
import { seedProfile } from './seed'

test('loads without errors, and keeps the dark theme after a reload', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  // The second name is that of a build with cloud sync.
  await page.getByRole('button', { name: /Open saved data|Sign in or open a backup/ }).click()
  await page.getByRole('tab', { name: 'Appearance' }).click()
  await page.getByText('Dark', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(errors).toEqual([])
})

test('the side menu stays small after a reload', async ({ page }) => {
  await seedProfile(page, [
    {
      id: 's1',
      name: 'Exchange',
      courses: [{ id: 'c1', name: 'Logic', color: 'hsl(120, 45%, 50%)' }],
    },
  ])
  await page.goto('/')
  const width = async () => (await page.getByRole('complementary').boundingBox())!.width
  const full = await width()
  await page.getByRole('button', { name: 'Minimize menu' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Expand menu' })).toBeVisible()
  expect(await width()).toBeLessThan(full / 2)
  await page.getByRole('link', { name: 'Logic' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Logic' })).toBeVisible()
})
