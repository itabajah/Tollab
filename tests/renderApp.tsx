import { act, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { z } from 'zod'
import App from '@/App'
import { semesterSchema, type courseSchema } from '@/domain/model'
import { Providers } from '@/features/app/Providers'
import type { AssistantClient } from '@/services/assistant/client'
import { createMemoryStorage } from '@/services/storage/localStore'
import { createAssistantController } from '@/store/assistantController'
import { createSession } from '@/store/session'
import { createSyncController } from '@/store/syncController'
import type { AuthService } from '@/services/firebase/auth'
import { createFakeBackend } from '@/services/sync/fakeBackend'
import { setMessages } from '@/lib/i18n'
import { ar } from '@/lib/i18n/ar'
import { en } from '@/lib/i18n/en'
import { he } from '@/lib/i18n/he'
import type { Language } from '@/lib/i18n/languages'

const MESSAGES = { en, he, ar }

type CourseInput = z.input<typeof courseSchema>

/** Winter 2026-2027 with two courses: classes 25 October to 28 January, exams in February. */
export const courses: CourseInput[] = [
  {
    id: 'calc',
    name: 'חשבון 1מ׳',
    color: 'hsl(210, 45%, 50%)',
    schedule: [
      { id: 'l', day: 3, start: '10:30', end: '12:30', type: 'lecture', room: 'טאוב 2' },
      { id: 't', day: 4, start: '14:30', end: '16:30', type: 'tutorial' },
    ],
    exams: { moedA: '2027-02-07', moedB: '2027-03-07' },
    homework: [
      { id: 'late', title: 'Sheet 8', dueDate: '2026-12-22' },
      { id: 'soon', title: 'Sheet 9', dueDate: '2026-12-24', dueTime: '12:00' },
      { id: 'done', title: 'Sheet 7', dueDate: '2026-12-15', completed: true },
    ],
    recordings: {
      tabs: [
        {
          id: 'lectures',
          name: 'Lectures',
          items: [
            { id: 'r1', name: 'Lecture 1', watched: true },
            { id: 'r2', name: 'Lecture 2', videoLink: 'https://example.com/v' },
          ],
        },
      ],
    },
  },
  {
    id: 'algebra',
    name: 'Algebra',
    color: 'hsl(30, 45%, 50%)',
    schedule: [{ id: 'a', day: 3, start: '14:30', end: '16:30', type: 'lecture' }],
    exams: { moedA: '2027-02-14', moedB: '' },
    homework: [{ id: 'nodate', title: 'Project', dueDate: '' }],
  },
]

export const winter = (overrides: Partial<z.input<typeof semesterSchema>> = {}) =>
  semesterSchema.parse({
    id: 'winter',
    name: 'Winter 2026-2027',
    startDate: '2026-10-25',
    endDate: '2027-01-28',
    courses,
    ...overrides,
  })

/**
 * The whole app at `address`, with the clock stopped at `now`, on a phone or in a
 * `wide` window. Clock and window are back to normal after the test.
 */
export function renderApp({
  now = '2026-12-23T11:00',
  address = '',
  wide = false,
  /** Whether the device is set to dark mode. */
  deviceDark = false,
  /** Of the interface; its texts are loaded before anything is drawn. */
  language = 'en' as Language,
  semester = winter() as ReturnType<typeof winter> | null,
  /** The network; offline unless a test needs it. */
  fetch = (() => Promise.reject(new Error('offline'))) as typeof globalThis.fetch,
  /** What the assistant answers; there is no assistant without it. */
  ask = null as AssistantClient['ask'] | null,
  /** The Google sign-in. With it, the assistant answers only who is signed in. */
  auth = null as AuthService | null,
} = {}) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) })
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('color-scheme') ? deviceDark : wide === query.includes('min-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.stubGlobal('fetch', fetch)
  onTestFinished(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setMessages(en)
  })
  window.location.hash = address
  const session = createSession({ storage: createMemoryStorage(), now: () => new Date() })
  if (semester) {
    const { data, setData, selectSemester } = session.appStore.getState()
    setData({ ...data, semesters: [semester] })
    selectSemester(semester.id)
  }
  const assistant =
    ask &&
    createAssistantController({
      session,
      storage: createMemoryStorage(),
      client: { ask, wake: async () => {} },
      readFile: async () => ({ images: [], cut: false }),
      needsSignIn: auth !== null,
    })
  const syncController =
    auth &&
    createSyncController({
      session,
      storage: createMemoryStorage(),
      clientId: 'c',
      auth,
      createBackend: () => createFakeBackend(),
    })
  setMessages(MESSAGES[language])
  session.language.setState({ language })
  const user = userEvent.setup()
  render(
    <Providers session={session} assistant={assistant} syncController={syncController}>
      <App />
    </Providers>,
  )
  const open = (hash: string) =>
    act(async () => {
      window.location.hash = hash
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
  const semesterNow = () => session.appStore.getState().data.semesters[0]!
  return { user, session, assistant, open, semesterNow }
}
