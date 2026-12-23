import { expect, test, type Page } from '@playwright/test'
import { seedProfile } from './seed'

const course = (name: string) => ({ id: name, name, color: 'hsl(210, 45%, 50%)' })

const addCourse = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Add Course' }).click()
  await page.getByLabel('Course name').fill(name)
  await page.getByRole('button', { name: 'Save Course' }).click()
}

const card = (page: Page, name: string) => page.getByRole('button', { name: `Edit ${name}` })

test('two open tabs keep each other’s changes', async ({ context }) => {
  const [first, second] = [await context.newPage(), await context.newPage()]
  for (const page of [first, second]) {
    await seedProfile(page, [{ id: 's1', name: 'Exchange', courses: [course('Algorithms')] }])
    await page.goto('/')
  }

  await addCourse(first, 'Calculus')
  await expect(card(second, 'Calculus')).toBeVisible()
  await addCourse(second, 'Physics')
  await expect(card(first, 'Physics')).toBeVisible()

  await first.reload()
  for (const name of ['Algorithms', 'Calculus', 'Physics']) {
    await expect(card(first, name)).toBeVisible()
  }
})

test('the selected semester is still selected after a reload', async ({ page }) => {
  await seedProfile(page, [
    { id: 's1', name: 'Exchange', courses: [course('Algorithms')] },
    { id: 's2', name: 'Preparation', courses: [course('Calculus')] },
  ])
  await page.goto('/')
  const picker = page.getByLabel('Semester', { exact: true })
  const other = (await picker.inputValue()) === 's1' ? 's2' : 's1'
  await picker.selectOption(other)
  await page.reload()
  await expect(picker).toHaveValue(other)
})
