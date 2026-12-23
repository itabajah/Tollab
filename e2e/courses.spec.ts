import { expect, test } from '@playwright/test'
import { seedProfile } from './seed'

const semester = {
  id: 's1',
  name: 'Spring 2026',
  startDate: '2026-03-01',
  endDate: '2026-06-28',
  courses: [
    {
      id: 'c1',
      name: 'מערכות ספרתיות ומבנה המחשב',
      color: 'hsl(210, 45%, 50%)',
      schedule: [{ day: 1, start: '10:00', end: '12:00', type: 'lecture', room: 'Ullmann 306' }],
      homework: [{ id: 'h1', title: 'Wet 1', dueDate: '2026-03-10' }],
    },
  ],
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 2, 2, 11, 0)) // a Monday, halfway through the class
  await seedProfile(page, [semester])
  await page.goto('/')
})

test('Today shows how much of the class has passed', async ({ page }) => {
  await expect(page.getByText('1 h left')).toBeVisible()
  const share = await page
    .getByTestId('elapsed')
    .evaluate((el) => el.getBoundingClientRect().width / el.parentElement!.clientWidth)
  expect(share).toBeCloseTo(0.5, 1)
})

test('Back returns from a course, and its page starts at the top', async ({ page }) => {
  await page
    .getByRole('main')
    .getByRole('link', { name: /מערכות/ })
    .first()
    .click()
  await expect(page.getByRole('heading', { name: 'Classes' })).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible()
})

test('a link from the semester map opens the homework it names', async ({ page }) => {
  await page.goto('/#/semester')
  await page.getByRole('link', { name: /^Wet 1/ }).click()
  await expect(page.getByLabel('Title')).toHaveValue('Wet 1')
  await expect(page.getByLabel('Title')).toBeInViewport()
})

/** Only a real layout engine reorders mixed Hebrew and English text. */
test('a Hebrew name does not pull the English around it apart', async ({ page }) => {
  await page.goto('/#/courses')
  const status = page.getByText(/In class until 12:00/)
  const { fragments, direction } = await status.evaluate((el) => {
    const text = document.createRange()
    text.selectNodeContents(el.firstChild!)
    return { fragments: text.getClientRects().length, direction: getComputedStyle(el).direction }
  })
  expect(fragments).toBe(1)
  expect(direction).toBe('ltr')
})
