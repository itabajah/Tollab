import { expect, test } from '@playwright/test'

test('the first visit leads to a semester, a course and homework that stay', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Import from Cheesefork' })).toBeVisible()
  await page.getByRole('button', { name: 'Start empty' }).click()
  await page.getByRole('button', { name: 'Add semester' }).click()

  await page.getByRole('button', { name: 'Add a course' }).click()
  await page.getByLabel('Course name').fill('חשבון דיפרנציאלי 1מ׳')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: /חשבון/ })).toBeVisible()

  await page.getByRole('link', { name: 'Today' }).click()
  await page.getByRole('button', { name: 'Add homework' }).first().click()
  await page.getByLabel(/Type it/).fill('גיליון 9 חדו"א מחר 23:59')
  await expect(page.getByRole('dialog')).toContainText(/Due .*, 23:59/)
  await page.keyboard.press('Enter')

  await page.reload()
  const row = page
    .getByRole('region', { name: 'To do' })
    .getByRole('listitem')
    .filter({ hasText: 'גיליון 9' })
  await expect(row).toContainText('Tomorrow, 23:59')
  await row.getByRole('checkbox').click()
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row).toBeVisible()
})
