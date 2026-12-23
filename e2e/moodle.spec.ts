import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { seedProfile } from './seed'

const file = readFileSync(
  fileURLToPath(new URL('../src/services/importers/__fixtures__/moodle.ics', import.meta.url)),
)

for (const [name, use] of [
  ['computer', { viewport: { width: 1280, height: 800 } }],
  ['phone', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }],
] as const) {
  test.describe(name, () => {
    test.use({ ...use, timezoneId: 'Asia/Jerusalem' })

    test('homework from a Moodle file, twice', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-23T10:00:00+02:00'))
      await seedProfile(page, [
        {
          id: 's1',
          name: 'Winter 2026-2027',
          courses: [
            { id: 'c1', name: 'אלגוריתמים 1', number: '02340247', color: 'hsl(210, 45%, 50%)' },
            { id: 'c2', name: 'מערכות הפעלה', number: '02340123', color: 'hsl(30, 45%, 50%)' },
          ],
        },
      ])
      await page.goto('/')
      const main = page.getByRole('main')
      const open = async () => {
        await main.getByRole('button', { name: 'Add homework' }).click()
        await page.getByRole('button', { name: 'Import from Moodle' }).click()
        await page
          .getByLabel('Moodle calendar file')
          .setInputFiles({ name: 'icalexport.ics', mimeType: 'text/calendar', buffer: file })
      }

      await open()
      await expect(page.getByRole('checkbox', { name: /גיליון 9.*23:59/ })).toBeChecked()
      await expect(page.getByRole('checkbox', { name: /Sheet 8.*Already past/ })).not.toBeChecked()
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(wide).toBe(0)
      await page.getByRole('button', { name: 'Add 4' }).click()
      await main.getByRole('checkbox', { name: 'גיליון 9' }).click()
      await expect(main.getByRole('checkbox', { name: 'Sheet 10' })).toBeVisible()

      await page.reload()
      await open()
      await expect(page.getByText('3 are already in Tollab', { exact: false })).toBeVisible()
      await page.getByRole('button', { name: 'Done' }).click()
      await expect(main.getByRole('checkbox', { name: 'Sheet 10' })).toHaveCount(1)
      await expect(main.getByRole('checkbox', { name: 'גיליון 9' })).toHaveCount(0)
    })
  })
}
