import { expect, test, type Page } from '@playwright/test'
import { seedProfile } from './seed'

const homework = [
  { id: 'a', title: 'Sheet 1', dueDate: '2026-12-26' },
  { id: 'b', title: 'Sheet 2', dueDate: '2026-12-28' },
  { id: 'c', title: 'Sheet 3', dueDate: '' },
]

async function open(page: Page, more: object = {}) {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 11, 0))
  const course = { id: 'c1', name: 'Algebra', color: 'hsl(210, 45%, 50%)', homework, ...more }
  await seedProfile(page, [{ id: 's1', name: 'Winter 2026-2027', courses: [course] }])
}

const saved = (page: Page) =>
  page.evaluate(() => {
    const profile = JSON.parse(localStorage.getItem('tollab:v3:profile:p1')!)
    return profile.data.semesters[0].courses[0].homework as typeof homework
  })

/** Only a real browser reads a date while its year is typed, and loses the place when a row moves. */
test('a due date can be typed while the list is sorted by it', async ({ page }) => {
  await open(page)
  for (const [place, title] of [
    ['/#/course/c1', 'Sheet 3'],
    ['/#/course/c1', 'Sheet 1'],
    ['/', 'Sheet 2'],
  ] as const) {
    await page.goto(place)
    await page.getByRole('button', { name: title }).click()
    await page.getByLabel('Due date', { exact: true }).focus()
    await page.keyboard.type('01052027')
    // Past the button that opens the calendar.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.type('0930AM')
    await page.getByRole('button', { name: 'Close', exact: true }).click()
  }
  const due = { dueDate: '2027-01-05', dueTime: '09:30' }
  await expect.poll(() => saved(page)).toMatchObject([due, due, due])
})

test('a title can be typed while the list is sorted by it', async ({ page }) => {
  await open(page, { homeworkSort: 'name_asc' })
  await page.goto('/#/course/c1')
  await page.getByRole('button', { name: 'Sheet 1' }).click()
  await page.getByLabel('Title').press('Home')
  await page.keyboard.type('Wet and ')
  await expect(page.getByLabel('Title')).toHaveValue('Wet and Sheet 1')
  await expect.poll(async () => (await saved(page))[0]!.title).toBe('Wet and Sheet 1')
})
