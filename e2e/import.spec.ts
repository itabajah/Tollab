import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../src/services/${path}`, import.meta.url)), 'utf8')
const calendar = read('importers/__fixtures__/cheesefork-winter-2026.ics')
const oldProfile = read('storage/__fixtures__/profile-before-class-details.json')

/** Someone who used the first version opens this one and imports their calendar file. */
test('importing a Cheesefork file into data from the first version', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00'))
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    const url = route.request().url()
    if (url.endsWith('courses_2026_200.json')) {
      return route.fulfill({ body: read('importers/__fixtures__/catalog-2026-200.json') })
    }
    if (url.endsWith('latest.json')) {
      return route.fulfill({ body: read('importers/__fixtures__/semester-dates.json') })
    }
    return route.fulfill({ status: 404 })
  })
  await page.addInitScript((profile) => {
    if (localStorage.getItem('tollab:v3:profiles')) return
    localStorage.setItem('tollab:v3:profiles', JSON.stringify([{ id: 'p1', name: 'Me' }]))
    localStorage.setItem('tollab:v3:active', 'p1')
    localStorage.setItem('tollab:v3:profile:p1', profile)
  }, oldProfile)
  await page.goto('/')

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('tab', { name: 'Import' }).click()
  await page.getByLabel('Calendar file').setInputFiles({
    name: 'winter-2026-2027.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(calendar),
  })

  const preview = page.getByRole('dialog', { name: 'Check what was found' })
  await expect(preview.getByRole('checkbox', { name: /אלגוריתמים 1/ })).toBeChecked()
  await expect(preview.getByRole('checkbox', { name: /עבודה/ })).not.toBeChecked()
  await expect(preview.getByText(/Move the Moed A exam/)).toBeVisible()
  await preview.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByText(/4 new and 1 changed courses/)).toBeVisible()

  await page.reload()
  await page.goto('/#/courses')
  await expect(page.getByRole('main').getByRole('link', { name: /מערכות הפעלה/ })).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: /Reading group/ })).toBeVisible()
  await expect(page.getByText('עבודה')).toHaveCount(0)
})
