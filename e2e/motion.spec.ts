import { expect, test } from '@playwright/test'
import { seedProfile } from './seed'

const homework = ['Sheet 1', 'Sheet 2', 'Sheet 3'].map((title, i) => ({
  id: `h${i}`,
  title,
  dueDate: '2026-03-0' + (i + 3),
}))

test.beforeEach(async ({ page }) => {
  await seedProfile(page, [
    {
      id: 's1',
      name: 'Exchange',
      courses: [{ id: 'c1', name: 'Calculus', color: 'hsl(210, 45%, 50%)', homework }],
    },
  ])
})

test('ticked homework fades out with its tick, and an early Undo brings back one row', async ({
  page,
}) => {
  await page.goto('/')
  const rows = page.getByRole('listitem').filter({ hasText: 'Sheet' })
  await expect(rows).toHaveCount(3)
  // The row is already off the list here; what is left of it is fading out.
  const leaving = await page.evaluate(async () => {
    const box = document.querySelector<HTMLElement>('[role="checkbox"][aria-label="Sheet 1"]')!
    box.click()
    await new Promise((done) => setTimeout(done, 60))
    return { shown: box.isConnected, state: box.dataset.state }
  })
  expect(leaving).toEqual({ shown: true, state: 'checked' })
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText('Sheet 1')
  await expect(page.getByRole('checkbox', { name: 'Sheet 1' })).not.toBeChecked()
})

test('with less motion asked for, a ticked row leaves at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Sheet 1' })).toBeVisible()
  const shown = await page.evaluate(async () => {
    const box = document.querySelector<HTMLElement>('[role="checkbox"][aria-label="Sheet 1"]')!
    box.click()
    await new Promise((done) => setTimeout(done, 60))
    return box.isConnected
  })
  expect(shown).toBe(false)
})
