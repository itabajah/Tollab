import { CONSENT } from '@/lib/assistantCompanies'
import { appendFileSync, readFileSync } from 'node:fs'
import { setMessages } from '@/lib/i18n'
import { ar } from '@/lib/i18n/ar'
import { en } from '@/lib/i18n/en'
import { he } from '@/lib/i18n/he'
import { createAssistantClient } from '@/services/assistant/client'
import { createCourseCatalog } from '@/services/assistant/courseCatalog'
import { parseCatalog } from '@/services/importers/catalog'
import { emptyChat, saveAssistant } from '@/services/storage/assistant'
import { createMemoryStorage } from '@/services/storage/localStore'
import { createAssistantController, type ChangeCard } from '@/store/assistantController'
import { createSession } from '@/store/session'
import { serviceRequest } from '../workers/assistant/service.js'
import { cases, type Case, type Expected } from './cases'
import { NOW, semester } from './semester'

/**
 * Real-life requests to the published agent, through the same code as in the app.
 * Run it after every change to the agent or to what it is sent:
 *
 *   ASSISTANT_URL=https://…/agents/study_assistant ASSISTANT_KEY=… \
 *     pnpm vitest run --config evals/vitest.config.ts
 *
 * With SERVICE_URL and SERVICE_KEY instead, it asks another AI service the way the gate
 * would, with the settings in workers/assistant/wrangler.toml.
 *
 * Answers differ from run to run, so EVAL_REPEAT=3 asks everything three times.
 * EVAL_CATALOG names a whole catalog file to look courses up in, not the six in the tests.
 * EVAL_OUT names a file to add all answers to, for reading how they sound.
 */
const { ASSISTANT_URL = '', ASSISTANT_KEY = '', EVAL_REPEAT = '1', EVAL_OUT = '' } = process.env
const { SERVICE_URL = '', SERVICE_KEY = '' } = process.env
if (!(SERVICE_URL && SERVICE_KEY) && !(ASSISTANT_URL && ASSISTANT_KEY))
  throw new Error('Set ASSISTANT_URL and ASSISTANT_KEY, or SERVICE_URL and SERVICE_KEY')

const wrangler = readFileSync(
  new URL('../workers/assistant/wrangler.toml', import.meta.url),
  'utf8',
)
const SERVICE_REQUEST = /^SERVICE_REQUEST = '(.*)'$/m.exec(wrangler)?.[1] ?? '{}'

/** The question in the form for Kotama, turned into one for the other service. */
function toService(init?: RequestInit): [string, RequestInit] {
  const { user_prompt, user_context, files_input } = JSON.parse(init?.body as string) as {
    user_prompt: string
    user_context: string
    files_input?: { data: string }[]
  }
  const { url, headers, body } = serviceRequest(
    { SERVICE_URL, SERVICE_KEY, SERVICE_REQUEST },
    {
      prompt: user_prompt,
      context: user_context,
      images: (files_input ?? []).map(({ data }) => data),
    },
  )
  return [
    url,
    {
      ...init,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, stream_options: { include_usage: true } }),
    },
  ]
}

const used = { questions: 0, in: 0, out: 0 }
afterAll(() => console.log(`Used: ${JSON.stringify(used)}`))

const client = createAssistantClient({
  url: ASSISTANT_URL || SERVICE_URL,
  fetch: async (url, init) => {
    const headers = { ...init?.headers, 'X-API-Key': ASSISTANT_KEY, 'X-Kotama-Auth': 'api_key' }
    const response = await (SERVICE_URL
      ? fetch(...toService(init))
      : fetch(url, { ...init, headers }))
    void response
      .clone()
      .text()
      .then((text) => {
        const tokens =
          /"token_input": ?(\d+), "token_output": ?(\d+), "rounds"/.exec(text) ??
          /"prompt_tokens": ?(\d+), ?"completion_tokens": ?(\d+)/.exec(text)
        used.questions += 1
        used.in += Number(tokens?.[1] ?? 0)
        used.out += Number(tokens?.[2] ?? 0)
      })
      .catch(() => {})
    return response
  },
})

/** A few courses of the real catalog. Nothing is downloaded. */
const { EVAL_CATALOG } = process.env
const courses = parseCatalog(
  JSON.parse(
    readFileSync(
      EVAL_CATALOG ??
        new URL('../src/services/importers/__fixtures__/catalog-2026-200.json', import.meta.url),
      'utf8',
    ),
  ),
)
const openCatalog = async (syllabus?: string) => {
  const mine = new Map(courses)
  const course = mine.get('02340123')
  if (syllabus && course) mine.set(course.number, { ...course, syllabus })
  return createCourseCatalog(() => ({
    term: async () => mine,
    recent: async () => new Map(),
    semesterDates: async () => null,
  }))
}

async function ask({
  language,
  say,
  file,
  openCourse,
  chat = [],
  daysOff = [],
  oldSite = false,
  extraHomework,
  syllabus,
  recording,
}: Case) {
  setMessages({ en, he, ar }[language])
  const storage = createMemoryStorage()
  const session = createSession({ storage, now: () => NOW })
  session.language.setState({ language })
  const { data, setData, selectSemester } = session.appStore.getState()
  const mine = structuredClone(semester)
  mine.studyPlan.daysOff = daysOff
  if (extraHomework) {
    const [first] = mine.courses
    first!.homework.push({ ...first!.homework[1]!, id: 'hzz901', title: extraHomework })
  }
  if (recording) mine.courses[0]!.recordings.tabs[0]!.items[0]!.name = recording
  setData({ ...data, semesters: [mine] })
  selectSemester(mine.id)
  const { activeProfileId } = session.profilesStore.getState()
  saveAssistant(storage, {
    on: true,
    agreed: CONSENT,
    restUntil: 0,
    turnedOff: '',
    profiles: { [activeProfileId]: { ...emptyChat(), messages: chat } },
  })
  const assistant = createAssistantController({
    session,
    storage,
    client,
    now: () => NOW,
    ...(oldSite ? {} : { openCatalog: () => openCatalog(syllabus) }),
    readFile: async ({ name }) => {
      const data = readFileSync(new URL(`./files/${name}`, import.meta.url)).toString('base64')
      return { images: [{ mimeType: 'image/jpeg', data }], cut: false }
    },
  })
  if (say === undefined) await assistant.dailyCheck()
  else await assistant.send(say, file ? new File([], file) : undefined, openCourse)
  const { messages, problem } = assistant.store.getState()
  const answer = messages.at(-1)
  return { problem, answer: answer?.from === 'assistant' ? answer : undefined }
}

const fits = (card: ChangeCard, { doubt, ...fields }: Expected) =>
  card.doubt === doubt &&
  Object.entries(fields).every(([field, expected]) => {
    const value = (card.change as Record<string, unknown>)[field]
    return expected instanceof RegExp
      ? expected.test(String(value))
      : JSON.stringify(value) === JSON.stringify(expected)
  })

/** Every card is one of the expected changes, and none of those is missing. */
function sameChanges(cards: ChangeCard[], expected: Expected[]): boolean {
  const left = [...expected]
  for (const card of cards) {
    const index = left.findIndex((change) => fits(card, change))
    if (index < 0) return false
    left.splice(index, 1)
  }
  return left.length === 0
}

const letters = (text: string, script: RegExp) => text.match(script)?.length ?? 0
/** The reply without the names it quotes from the semester and from the changes. */
function ownWords(text: string, cards: ChangeCard[], looked = false) {
  const quoted = [
    ...semester.courses.flatMap(({ name, homework, recordings }) => [
      name,
      ...homework.map((hw) => hw.title),
      ...recordings.tabs.flatMap((tab) => tab.items.map((item) => item.name)),
    ]),
    ...cards.flatMap(({ change }) => ('title' in change ? [change.title ?? ''] : [])),
    ...(looked ? [...courses.values()].map(({ name }) => name) : []),
    'Tollab',
  ]
  return quoted
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .reduce((own, name) => own.replaceAll(name, ''), text)
}

function languageOf(own: string) {
  const counts = {
    he: letters(own, /\p{Script=Hebrew}/gu),
    ar: letters(own, /\p{Script=Arabic}/gu),
    en: letters(own, /\p{Script=Latin}/gu),
  }
  return (Object.keys(counts) as (keyof typeof counts)[]).sort((a, b) => counts[b] - counts[a])[0]
}

/** What is wrong with the answer, in words; empty when it is right. */
function faults(test: Case, { answer, problem }: Awaited<ReturnType<typeof ask>>): string[] {
  if (!answer) return problem || test.say !== undefined ? [`no answer: ${problem}`] : []
  const { text, cards = [], choices = [], partial, looked } = answer
  const { changes, only } = test
  const own = ownWords(text, cards, !!looked)
  const lists = changes?.length && Array.isArray(changes[0]) ? changes : [changes]
  const allowed = (lists as Expected[][]).some((list) => sameChanges(cards, list ?? []))
  const ids = semester.courses.flatMap(({ id, homework }) => [id, ...homework.map((hw) => hw.id)])
  return [
    changes && !allowed && 'other changes than expected',
    only &&
      cards.some(({ change }) => !only.includes(change.type)) &&
      'a change that isn’t allowed',
    test.looks && !looked && 'an answer without looking in the catalog',
    partial && 'changes that couldn’t be made',
    !text && 'no reply',
    text && languageOf(own) !== test.language && 'a reply in another language',
    test.language !== 'en' && /\p{Script=Latin}{2}/u.test(own) && 'an English word',
    test.language === 'ar' && /\p{Script=Hebrew}{3}/u.test(own) && !test.file && 'a Hebrew word',
    text.length > 900 && 'a long reply',
    /\*\*|^#|^\s*[-*] |```/m.test(text) && 'Markdown',
    ids.some((id) => text.includes(id)) && 'an id in the reply',
    /\p{Extended_Pictographic}/u.test(text) && 'emoji',
    choices.length < (test.choices ?? 0) && 'too few choices',
    test.reply && !test.reply.test(text) && 'something missing in the reply',
    test.notReply?.test(text) && 'something in the reply that mustn’t be',
  ].filter((fault): fault is string => Boolean(fault))
}

const rounds = Array.from({ length: Number(EVAL_REPEAT) }, (_, round) => round + 1)
describe.each(rounds)('round %i', () => {
  it.concurrent.each(cases)('$language: $name', async (test) => {
    const result = await ask(test)
    const wrong = faults(test, result)
    const { text, cards, choices } = result.answer ?? {}
    const seen = {
      say: test.say,
      text,
      choices,
      changes: cards?.map(({ change, doubt }) => ({ ...change, doubt })),
    }
    if (EVAL_OUT)
      appendFileSync(EVAL_OUT, `${JSON.stringify({ name: test.name, wrong, ...seen })}\n`)
    if (wrong.length > 0) throw new Error(`${wrong.join(', ')}\n${JSON.stringify(seen, null, 1)}`)
  })
})
