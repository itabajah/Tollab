import { devices, expect, test, type Page } from '@playwright/test'
import { seedProfile } from './seed'

/** The app on a phone: a narrow screen, and no mouse to hover with. */
const { defaultBrowserType: _desktopOnly, ...phone } = devices['Pixel 7']
test.use({ ...phone, viewport: { width: 360, height: 740 } })

const course = {
  id: 'c1',
  name: 'Algorithms',
  color: 'hsl(210, 45%, 50%)',
  schedule: [{ day: 1, start: '10:00', end: '12:00' }],
  homework: Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, title: `Sheet ${i}` })),
  recordings: {
    tabs: [
      { id: 'lectures', name: 'Lectures', items: [{ id: 'r1', name: 'Lecture 1' }] },
      { id: 'tutorials', name: 'Tutorials', items: [] },
    ],
  },
}

test.beforeEach(async ({ page }) => {
  const others = ['Calculus', 'Physics', 'Logic', 'Statistics', 'Chemistry'].map((name) => ({
    id: name,
    name,
    color: 'hsl(120, 45%, 50%)',
  }))
  await seedProfile(page, [{ id: 's1', name: 'Exchange', courses: [course, ...others] }])
  await page.goto('/')
})

const openCourse = (page: Page) => page.getByRole('button', { name: /Edit Algorithms/ }).click()

test('a recording shows its Edit and Delete buttons', async ({ page }) => {
  await openCourse(page)
  const actions = page.getByRole('button', { name: 'Edit', exact: true }).locator('..')
  await expect(actions).toHaveCSS('opacity', '1')
})

test('the course details fit the width of the screen', async ({ page }) => {
  await openCourse(page)
  await page.getByRole('tab', { name: 'Details' }).click()
  await expect(page.getByLabel('Course name')).toBeVisible()
  const tooWide = await page
    .getByRole('dialog')
    .evaluate((dialog) =>
      [dialog, ...Array.from(dialog.querySelectorAll('*'))]
        .filter(
          (el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === 'auto',
        )
        .map((el) => `${el.className}: ${el.scrollWidth} > ${el.clientWidth}`),
    )
  expect(tooWide).toEqual([])
})

test('the homework shortcut never covers the Schedule/Exams switch', async ({ page }) => {
  const shortcut = page.getByRole('button', { name: 'Scroll to homework' })
  const viewSwitch = page.getByRole('group', { name: 'Right panel view' })
  // Bring the switch to the bottom edge, where the shortcut floats.
  await viewSwitch.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await page.evaluate(() => window.scrollBy(0, 16))
  const [a, b] = [(await shortcut.boundingBox())!, (await viewSwitch.boundingBox())!]
  expect(a.y < b.y + b.height && b.y < a.y + a.height).toBe(true) // same height on the screen
  expect(a.x + a.width <= b.x || b.x + b.width <= a.x).toBe(true)

  await shortcut.click()
  await expect(page.getByRole('heading', { name: 'Homework', exact: true })).toBeInViewport()
  await expect(shortcut).toBeHidden() // it has nothing left to do, and would cover the list
})
