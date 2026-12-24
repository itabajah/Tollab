import { expect, test } from '@playwright/test'
import { seedProfile } from './seed'

const course = {
  id: 'c1',
  name: 'חשבון דיפרנציאלי ואינטגרלי 2מ׳',
  color: 'hsl(210, 45%, 50%)',
  schedule: [0, 1, 2, 3, 4].map((day) => ({ day, start: '00:00', end: '23:59' })),
  exams: { moedA: '2099-02-07', moedB: '' },
  homework: [{ id: 'h', title: 'Sheet 1', dueDate: '2026-03-02', dueTime: '23:59' }],
  recordings: {
    tabs: [{ id: 'lectures', name: 'Lectures', items: [{ id: 'r1', name: 'Lecture 1' }] }],
  },
}

const SCREENS = ['', 'week', 'semester', 'exams', 'courses', 'statistics', 'course/c1', 'import']

test.beforeEach(async ({ page }) => {
  await seedProfile(page, [{ id: 's1', name: 'Exchange', courses: [course] }])
})

for (const style of ['petrol', 'pomegranate', 'tiles', 'ink', 'lilac']) {
  // The narrowest phone in use, the largest text a browser offers, and the smallest computer.
  test(`every screen fits in the ${style} style`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('tollab:v3:style', value), style)
    for (const [width, fontSize] of [
      [320, '100%'],
      [390, '200%'],
      [1024, '100%'],
    ] as const) {
      await page.setViewportSize({ width, height: 740 })
      for (const screen of SCREENS) {
        await page.goto(`/#/${screen}`)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.evaluate((size) => (document.documentElement.style.fontSize = size), fontSize)
        const extra = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        expect(extra, `${screen || 'today'} at ${width}px`).toBe(0)
      }
    }
  })
}

test('a style picked in the settings is still there after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  const font = () => page.evaluate(() => getComputedStyle(document.body).fontFamily)
  expect(await font()).toContain('Rubik')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('tab', { name: 'Appearance' }).click()
  await page.getByText('Tiles', { exact: true }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-style', 'tiles')
  expect(await font()).toContain('Fredoka')
  await expect(page.getByRole('link', { name: /Next exam in/ })).toBeVisible()
})
