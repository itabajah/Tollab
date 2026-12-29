import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { seedProfile } from './seed'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)))
const calendar = {
  name: 'icalexport.ics',
  type: 'text/calendar',
  data: read('../src/services/importers/__fixtures__/moodle.ics').toString('base64'),
}
const photo = {
  name: 'syllabus.jpg',
  type: 'image/jpeg',
  data: read('./fixtures/syllabus.jpg').toString('base64'),
}

type Dropped = typeof photo

/** What the browser does when files from the computer are held over the page. */
async function drag(page: Page, events: string[], files: Dropped[], target = 'body') {
  const dataTransfer = await page.evaluateHandle((list) => {
    const transfer = new DataTransfer()
    for (const { name, type, data } of list) {
      const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))
      transfer.items.add(new File([bytes], name, { type }))
    }
    return transfer
  }, files)
  for (const event of events) await page.dispatchEvent(target, event, { dataTransfer })
}

let sent: string[]

test.use({ timezoneId: 'Asia/Jerusalem' })
test.beforeEach(async ({ page }) => {
  sent = []
  await page.clock.install({ time: new Date('2026-12-23T11:00:00+02:00') })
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
  await page.route('**/__assistant/agents', (route) => route.fulfill({ json: {} }))
  await page.route('**/__assistant/agents/study_assistant/run/stream', async (route) => {
    sent.push(route.request().postData() ?? '')
    const result = JSON.stringify({ status: 'completed', output: { reply: 'Hello.' } })
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `event: result\ndata: ${result}\n\n`,
    })
  })
  await page.goto('/#/assistant')
  await page.getByRole('button', { name: 'Agree and turn on' }).click()
  await expect(page.getByText('Hello.')).toBeVisible()
  sent = []
})

test('a file dropped anywhere on the page goes with the next message', async ({ page }) => {
  const sign = page.getByTestId('assistant-drop')
  await drag(page, ['dragenter', 'dragover'], [photo], 'nav')
  await expect(sign).toBeVisible()
  await drag(page, ['drop'], [photo], 'nav')
  await expect(sign).toHaveCount(0)
  await expect(page.getByText(photo.name)).toBeVisible()
  expect(sent).toHaveLength(0) // not before the student sends it
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]).toContain('image/jpeg')
})

test('a calendar from Moodle is read here, and nothing of it is sent', async ({ page }) => {
  // In the panel over another page, where the preview opens on top of the chat.
  await page.goto('/#/courses')
  await page.getByRole('button', { name: 'Ask the assistant' }).click()
  const panel = page.getByRole('dialog')
  await expect(panel.getByText('Hello.')).toBeVisible()
  await drag(page, ['dragenter', 'dragover', 'drop'], [calendar], '[role=dialog]')
  await expect(page.getByRole('checkbox', { name: /גיליון 9.*23:59/ })).toBeChecked()
  const saved = () => page.evaluate(() => localStorage.getItem('tollab:v3:profile:p1'))
  expect(await saved()).not.toContain('גיליון 9')
  await page.getByRole('button', { name: /^Add \d+/ }).click()
  await expect(panel.getByText(/From Moodle/)).toBeVisible()
  await expect.poll(saved).toContain('גיליון 9')
  expect(sent).toHaveLength(0)

  // The next question carries the homework, as any other, and nothing else of the file.
  await panel.getByRole('textbox').fill('What is due?')
  await page.keyboard.press('Enter')
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]).toContain('גיליון 9')
  for (const secret of ['להגיש בזוגות', 'VEVENT', '02340247.200'])
    expect(sent[0]).not.toContain(secret)
})

test('a file it can’t read is refused, and words dragged around are left alone', async ({
  page,
}) => {
  const page0 = page.url()
  await drag(
    page,
    ['dragenter', 'drop'],
    [{ name: 'notes.html', type: 'text/html', data: btoa('<script>alert(1)</script>') }],
  )
  await expect(page.getByRole('status').filter({ hasText: /./ })).toBeVisible()
  await expect(page.getByText('notes.html')).toHaveCount(0)
  expect(page.url()).toBe(page0)
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    transfer.setData('text/plain', 'words')
    document.body.dispatchEvent(
      new DragEvent('dragenter', { dataTransfer: transfer, bubbles: true }),
    )
  })
  await expect(page.getByTestId('assistant-drop')).toHaveCount(0)
})
