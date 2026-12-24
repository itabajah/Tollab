import { expect, test, type Page } from '@playwright/test'
import { seedProfile } from './seed'

const semester = {
  id: 's1',
  name: 'Winter 2026-2027',
  startDate: '2026-10-25',
  endDate: '2027-01-28',
  courses: [
    {
      id: 'algo',
      name: 'אלגוריתמים 1',
      color: 'hsl(210, 45%, 50%)',
      grade: '93',
      homework: [{ id: 'h3', title: 'תרגיל 3', dueDate: '2026-12-24' }],
      exams: { moedA: '2027-02-14' },
    },
  ],
}

interface Question {
  user_prompt: string
  user_context: string
  files_input?: { type: string; mime_type: string; data: string }[]
}

/** Answers in place of the agent, and keeps what it was asked. */
async function fakeAgent(page: Page, answer: (question: Question) => unknown) {
  const questions: Question[] = []
  await page.route('**/__assistant/agents', (route) => route.fulfill({ json: {} }))
  await page.route('**/__assistant/agents/study_assistant/run/stream', async (route) => {
    const question = route.request().postDataJSON() as Question
    questions.push(question)
    const result = JSON.stringify({ status: 'completed', output: answer(question) })
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `event: result\ndata: ${result}\n\n`,
    })
  })
  return questions
}

const homework = (title: string, due_date: string) => ({
  type: 'add_homework',
  course: 'algo',
  title,
  due_date,
  due_time: '23:59',
})

test.beforeEach(async ({ page }) => {
  await seedProfile(page, [semester])
  await page.clock.install({ time: new Date(2026, 11, 23, 11, 0) })
})

for (const file of ['syllabus.pdf', 'syllabus.jpg']) {
  test(`${file} is read, and added only once the student agrees`, async ({ page }) => {
    const errors: string[] = []
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
    const questions = await fakeAgent(page, ({ user_prompt }) =>
      user_prompt === 'FILE'
        ? {
            reply: 'Found these.',
            changes: [homework('HW 4', '2026-12-27'), homework('HW 5', '2027-01-17')],
          }
        : { reply: '' },
    )
    await page.goto('/#/assistant')
    await page.getByRole('button', { name: 'Agree and turn on' }).click()
    await page.getByTestId('assistant-file').setInputFiles(`e2e/fixtures/${file}`)
    await expect(page.getByText(file)).toBeVisible()
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.getByText('Found these.')).toBeVisible()

    const { files_input, user_context } = questions.at(-1)!
    expect(files_input).toHaveLength(1)
    expect(files_input![0]).toMatchObject({ type: 'image', mime_type: 'image/jpeg' })
    // A page with writing on it. A blank one is far smaller.
    expect(files_input![0]!.data.length).toBeGreaterThan(30_000)
    expect(user_context).toContain('אלגוריתמים 1')
    expect(user_context).not.toContain('93')

    const saved = () => page.evaluate(() => localStorage.getItem('tollab:v3:profile:p1'))
    expect(await saved()).not.toContain('HW 4')
    await page.getByRole('button', { name: 'Accept all 2' }).click()
    await expect(page.getByText('Homework added')).toHaveCount(2)
    await expect.poll(saved).toContain('HW 5')
    expect(errors).toEqual([])
  })
}

test('the daily check suggests on Today, and the chat survives a reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const questions = await fakeAgent(page, () => ({
    reply: 'Free Friday?',
    changes: [{ type: 'day_off', date: '2026-12-25', off: true }],
  }))
  await page.goto('/#/today')
  await page.getByRole('link', { name: 'Assistant' }).click()
  await page.getByRole('button', { name: 'Agree and turn on' }).click()
  await page.getByRole('button', { name: 'Accept' }).click()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Free Friday?')).toBeVisible()
  expect(questions.map(({ user_prompt }) => user_prompt)).toEqual(['DAILY_CHECK'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

test('turning it off in one tab turns it off in the other, and forgets the chat', async ({
  page,
  context,
}) => {
  await fakeAgent(page, () => ({ reply: 'Hello.' }))
  await page.goto('/#/assistant')
  await page.getByRole('button', { name: 'Agree and turn on' }).click()
  await page.getByRole('textbox').fill('a secret')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(page.getByText('Hello.').last()).toBeVisible()

  const other = await context.newPage()
  await other.goto('/#/assistant')
  await expect(other.getByText('a secret')).toBeVisible()
  await page.getByRole('button', { name: 'Assistant options' }).click()
  await page.getByRole('menuitem', { name: 'Turn off the assistant' }).click()
  await expect(other.getByRole('button', { name: 'Agree and turn on' })).toBeVisible()
  await expect(other.getByText('a secret')).toHaveCount(0)
  const saved = await other.evaluate(() => JSON.stringify({ ...localStorage }))
  expect(saved).not.toContain('a secret')
})

for (const style of ['petrol', 'pomegranate', 'tiles', 'ink', 'lilac']) {
  // The narrowest phone in use, and the largest text a browser offers.
  test(`it is on Today and fits a phone in the ${style} style`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('tollab:v3:style', value), style)
    await fakeAgent(page, () => ({
      reply: 'Free Friday?',
      changes: [{ type: 'day_off', date: '2026-12-25', off: true }],
    }))
    await page.setViewportSize({ width: 320, height: 740 })
    const fits = async () => {
      for (const size of ['100%', '200%']) {
        await page.evaluate((value) => (document.documentElement.style.fontSize = value), size)
        const extra = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        expect(extra, `text at ${size}`).toBe(0)
      }
      await page.evaluate(() => (document.documentElement.style.fontSize = ''))
    }
    await page.goto('/#/assistant')
    const agree = page.getByRole('button', { name: 'Agree and turn on' })
    await expect(agree).toBeVisible()
    await fits()
    await agree.click()
    await expect(page.getByText('Free Friday?')).toBeVisible()
    await fits()

    // The next day it suggests something again, and Today says so.
    await page.goto('/#/today')
    await page.clock.setFixedTime(new Date(2026, 11, 24, 11, 0))
    await page.reload()
    await expect(page.getByRole('link', { name: 'Assistant', exact: true })).toBeVisible()
    await page.getByRole('link', { name: /suggestions/ }).click()
    await expect(page.getByText('Free Friday?')).toHaveCount(2)
  })
}
