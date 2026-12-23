import { devices, expect, test } from '@playwright/test'
import { seedProfile } from './seed'

/** The app on a phone: a narrow screen, and no mouse to hover with. */
test.use({ ...devices['Pixel 7'], viewport: { width: 360, height: 740 } })

const course = {
  id: 'c1',
  name: 'חשבון דיפרנציאלי ואינטגרלי 2מ׳',
  color: 'hsl(210, 45%, 50%)',
  schedule: [{ day: 1, start: '10:00', end: '12:00' }],
  homework: Array.from({ length: 12 }, (_, i) => ({
    id: `h${i}`,
    title: `Sheet ${i}`,
    dueDate: '2026-03-02',
    dueTime: '23:59',
  })),
  homeworkGroups: [
    { id: 'g1', name: 'Webwork', total: 12, required: 10, weight: 5, rule: 'magen' },
    { id: 'g2', name: 'Written homework', total: 6, required: 5, weight: 5, rule: 'takef' },
  ],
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

for (const [screen, address] of [
  ['Today', '/'],
  ['Week', '/#/week'],
  ['Semester', '/#/semester'],
  ['Exams', '/#/exams'],
  ['Courses', '/#/courses'],
  ['Statistics', '/#/statistics'],
  ['Course page', '/#/course/c1'],
] as const) {
  test(`${screen} fits the width of the screen`, async ({ page }) => {
    await page.goto(address)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(extra).toBe(0)
  })
}

/** The narrowest phone in use, and the largest text a browser offers. */
for (const [what, width, fontSize] of [
  ['a 320px screen', 320, '100%'],
  ['text at 200%', 390, '200%'],
] as const) {
  test(`every screen fits ${what}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    for (const address of [
      '/',
      '/#/week',
      '/#/semester',
      '/#/exams',
      '/#/courses',
      '/#/statistics',
      '/#/course/c1',
      '/#/import',
    ]) {
      await page.goto(address)
      await page.addStyleTag({ content: `html { font-size: ${fontSize} }` })
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(extra, address).toBe(0)
    }
  })
}

test('the end of a long page is not hidden by the tabs', async ({ page }) => {
  await page.goto('/#/course/c1')
  await page.getByRole('heading', { level: 1 }).waitFor()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const last = (await page.getByRole('button', { name: 'Delete course' }).boundingBox())!
  const tabs = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual(tabs.y)
})

test('the class form fits, and Add homework stays in reach', async ({ page }) => {
  await page.goto('/#/course/c1')
  await page.getByRole('button', { name: 'Add class' }).click()
  await expect(page.getByLabel('Starts')).toBeVisible()
  const form = page.locator('form', { has: page.getByLabel('Starts') })
  expect(await form.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)

  await page.getByRole('navigation').getByRole('button', { name: 'Add homework' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add homework' })
  await expect(dialog.getByRole('button', { name: 'Add homework' })).toBeInViewport({ ratio: 1 })
})
