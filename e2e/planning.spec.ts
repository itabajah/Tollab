import { expect, test } from '@playwright/test'
import { seedProfile } from './seed'

const semester = {
  id: 's1',
  name: 'Winter 2026-2027',
  startDate: '2026-10-25',
  endDate: '2027-01-28',
  courses: [
    {
      id: 'c1',
      name: 'חשבון דיפרנציאלי ואינטגרלי 1מ׳',
      color: 'hsl(210, 45%, 50%)',
      points: '5',
      schedule: [{ day: 0, start: '10:30', end: '12:30', type: 'lecture' }],
      midterms: [{ id: 'm1', date: '2026-12-24', start: '17:00', end: '19:00' }],
      exams: { moedA: '2027-02-07' },
    },
  ],
  studyPlan: { hours: { 'c1:midterm:m1': 2 } },
}

test.beforeEach(async ({ page }) => {
  await seedProfile(page, [semester])
})

test('a running study timer survives a reload', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 23, 11, 0) })
  await page.goto('/')
  await page.getByRole('button', { name: /^Start studying/ }).click()
  await page.clock.runFor('10:00')
  await expect(page.getByRole('timer')).toContainText(/1:50:0|1:49:5/)
  await page.reload()
  await expect(page.getByRole('timer')).toContainText('left')
  await page.clock.runFor('01:50:01')
  await expect(page.getByRole('timer')).toBeHidden()
  await expect(page.getByRole('checkbox', { name: /^Studied for/ })).toBeChecked()
})

test('the calendar file downloads', async ({ page }) => {
  await page.goto('/#/semester')
  await page.getByRole('button', { name: 'Export to calendar' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save calendar file' }).click()
  expect((await download).suggestedFilename()).toBe('tollab-Winter-2026-2027.ics')
})

test('a link to an exam shows that exam, far down its course', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 500 })
  await page.clock.install({ time: new Date(2026, 11, 23, 11, 0) })
  await page.goto('/#/exams')
  await page.locator('a[href="#/course/c1/midterm/m1"]').first().click()
  const exams = page.getByRole('region', { name: 'Exams' })
  await expect(exams.getByText(/24 Dec/)).toBeInViewport()
})
