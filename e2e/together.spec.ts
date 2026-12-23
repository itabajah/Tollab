import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

const fixture = (name: string) =>
  readFileSync(
    fileURLToPath(new URL(`../src/services/importers/__fixtures__/${name}`, import.meta.url)),
  )

async function start(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00+02:00'))
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    const url = route.request().url()
    if (url.endsWith('courses_2026_200.json'))
      return route.fulfill({ body: fixture('catalog-2026-200.json') })
    if (url.endsWith('latest.json')) return route.fulfill({ body: fixture('semester-dates.json') })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/')
}

/** What is saved, by profile name. */
const saved = (page: Page) =>
  page.evaluate(() => {
    const profiles = JSON.parse(localStorage.getItem('tollab:v3:profiles')!) as {
      id: string
      name: string
    }[]
    return profiles.map(({ id, name }) => {
      const { data } = JSON.parse(localStorage.getItem(`tollab:v3:profile:${id}`)!)
      return { name, semesters: data.semesters, settings: data.settings, gradeGoal: data.gradeGoal }
    })
  })

test.use({ timezoneId: 'Asia/Jerusalem' })

test('a new student fills Tollab from every source, and moves it to another browser', async ({
  page,
  browser,
}) => {
  await start(page)
  const main = page.getByRole('main')
  await page.getByRole('button', { name: 'Import from Cheesefork' }).click()
  await page.getByLabel('Cheesefork calendar file').setInputFiles({
    name: 'winter.ics',
    mimeType: 'text/calendar',
    buffer: fixture('cheesefork-winter-2026.ics'),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page).toHaveURL(/#\/$/)

  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await page.getByLabel('Moodle calendar file').setInputFiles({
    name: 'icalexport.ics',
    mimeType: 'text/calendar',
    buffer: fixture('moodle.ics'),
  })
  await page.getByRole('button', { name: /^Add \d/ }).click()
  await expect(page.getByText(/From Moodle: added/)).toBeVisible()

  // The homework and the exams reach every screen that shows them.
  const nav = page.getByRole('navigation', { name: 'Main' })
  await nav.getByRole('link', { name: 'Today' }).click()
  await expect(main.getByRole('checkbox', { name: 'גיליון 9' })).toBeVisible()
  await nav.getByRole('link', { name: 'Semester' }).click()
  await expect(main.getByRole('link', { name: /גיליון 9/ }).first()).toBeVisible()
  await nav.getByRole('link', { name: 'Exams' }).click()
  await expect(main.getByText('אלגוריתמים 1').first()).toBeVisible()

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('tab', { name: 'Appearance' }).click()
  await page.getByText('Similar colors').click()
  await page.getByRole('tab', { name: 'Week' }).click()
  await page.getByLabel('Day starts at').selectOption('09:00')
  await page.getByRole('tab', { name: 'Profile' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Back up everything' }).click()
  const backup = await (await download).path()
  const before = await saved(page)
  expect(before[0]?.semesters[0].moodleItems.length).toBeGreaterThan(0)

  const other = await (await browser.newContext({ timezoneId: 'Asia/Jerusalem' })).newPage()
  await start(other)
  await other.getByRole('button', { name: 'Open saved data' }).click()
  await other.getByLabel('Backup file').setInputFiles(backup)
  await expect(other.getByText(/Restored/)).toBeVisible()
  expect(await saved(other)).toEqual(before)
  await other.reload()
  await expect(other.getByRole('checkbox', { name: 'גיליון 9' })).toBeVisible()
})
