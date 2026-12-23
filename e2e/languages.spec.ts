import { expect, test, type Page } from '@playwright/test'
import { seedProfile } from './seed'

const SCREENS = [
  '/',
  '/#/week',
  '/#/semester',
  '/#/exams',
  '/#/courses',
  '/#/statistics',
  '/#/course/c1',
  '/#/import',
]

// Nothing here is in English, so any English on screen is a text that was forgotten.
const course = {
  id: 'c1',
  name: 'חשבון דיפרנציאלי ואינטגרלי 2מ׳',
  color: 'hsl(210, 45%, 50%)',
  points: '5',
  schedule: [
    { day: 1, start: '10:00', end: '12:00', type: 'lecture', room: 'טאוב 2' },
    { day: 3, start: '14:00', end: '16:00', type: 'tutorial' },
  ],
  exams: { moedA: '2026-07-05', moedB: '2026-08-05' },
  grade: '88',
  homeworkGroups: [
    { id: 'g1', name: 'גיליונות', total: 12, required: 10, weight: 5, rule: 'magen' },
    { id: 'g2', name: 'וובוורק', total: 6, required: 5, weight: 10, rule: 'takef' },
    { id: 'g3', name: 'מעבדה' },
  ],
  recordings: { tabs: [{ id: 'lectures', name: 'Lectures', items: [{ id: 'r1', name: 'א' }] }] },
  homework: [
    {
      id: 'h1',
      title: 'גיליון 1',
      dueDate: '2026-03-02',
      dueTime: '23:59',
      groupId: 'g1',
      mark: 90,
    },
    { id: 'h2', title: 'גיליון 2', dueDate: '' },
  ],
}

/** Names that stay as they are in every language. */
const NAMES = /Tollab|Cheesefork|Moodle|YouTube|Panopto|Google|English/g

async function open(page: Page, language: string) {
  await seedProfile(page, [
    {
      id: 's1',
      name: 'Spring 2026',
      startDate: '2026-03-01',
      endDate: '2026-06-20',
      studyPlan: { hours: { 'c1:A': 20 } },
      courses: [course],
    },
  ])
  await page.addInitScript((code) => localStorage.setItem('tollab:v3:language', code), language)
  await page.goto('/')
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const [language, letters] of [
  ['he', /[א-ת]/],
  ['ar', /[ء-ي]/],
] as const) {
  test(`no screen has English left in it (${language})`, async ({ page }) => {
    await open(page, language)
    for (const address of SCREENS) {
      await page.goto(address)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      const texts = await page.evaluate(() =>
        [...document.querySelectorAll('body, body *')].flatMap((element) => [
          ...[...element.childNodes]
            .filter((n) => n.nodeType === 3)
            .map((n) => n.textContent ?? ''),
          ...['aria-label', 'title', 'placeholder', 'data-tip'].map(
            (name) => element.getAttribute(name) ?? '',
          ),
        ]),
      )
      expect(texts.join(' ')).toMatch(letters)
      expect(
        texts.filter((text) => /[A-Za-z]{2}/.test(text.replace(NAMES, ''))),
        address,
      ).toEqual([])
    }
  })

  for (const [what, width, fontSize] of [
    ['a 320px screen', 320, '100%'],
    ['text at 200%', 390, '200%'],
  ] as const) {
    test(`every screen fits ${what} (${language})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 })
      await open(page, language)
      for (const address of SCREENS) {
        await page.goto(address)
        await page.addStyleTag({ content: `html { font-size: ${fontSize} }` })
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        expect(await sideways(page), address).toBe(0)
      }
    })
  }
}

test.describe('with a browser in Hebrew', () => {
  test.use({ locale: 'he-IL' })

  test('a first visit opens in Hebrew, and another choice is kept', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'התחלה מאפס' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'he')

    await page.getByRole('button', { name: 'العربية' }).click()
    await expect(page.getByRole('button', { name: 'البدء من الصفر' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: 'البدء من الصفر' })).toBeVisible()
  })

  test('whoever used Tollab in English keeps it in English', async ({ page }) => {
    await seedProfile(page, [{ id: 's1', name: 'Spring 2026', courses: [course] }])
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Settings' }).first()).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  })
})
