import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { showDirection } from '@/features/app/showDirection'
import '@fontsource/pacifico/index.css'
import '@fontsource-variable/rubik/index.css'
// Letters of the other styles. The browser only fetches the ones it draws.
import '@fontsource-variable/heebo/index.css'
import '@fontsource-variable/alexandria/index.css'
import '@fontsource-variable/fredoka/index.css'
import '@fontsource-variable/baloo-bhaijaan-2/index.css'
import '@fontsource/ibm-plex-sans-hebrew/400.css'
import '@fontsource/ibm-plex-sans-hebrew/500.css'
import '@fontsource/ibm-plex-sans-hebrew/600.css'
import '@fontsource/ibm-plex-sans-hebrew/700.css'
import '@fontsource/ibm-plex-sans-arabic/400.css'
import '@fontsource/ibm-plex-sans-arabic/500.css'
import '@fontsource/ibm-plex-sans-arabic/600.css'
import '@fontsource/ibm-plex-sans-arabic/700.css'
import '@/styles/theme.css'
import '@/styles/styles.css'
import { createSession, UnreadableDataError } from '@/store/session'
import { createProblemReporter } from '@/store/problemReporter'
import { createAssistantController, type AssistantController } from '@/store/assistantController'
import { createAssistantClient } from '@/services/assistant/client'
import { createPasses } from '@/services/assistant/passes'
import { readFile } from '@/services/assistant/readFile'
import { createSyncController, type SyncController } from '@/store/syncController'
import { ensureClientId } from '@/services/storage/localStore'
import { firebaseConfigFromEnv } from '@/services/firebase/config'
import { createLazyCloud, type CloudSdk } from '@/services/firebase/lazyCloud'
import { Providers } from '@/features/app/Providers'
import { notifySaveError } from '@/features/app/saveError'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { DEVICE_DARK_QUERY, shownTheme } from '@/lib/theme'
import App from '@/App'

const storage = localStorage

// The sync controller is created after the session (it needs it), so the
// session's onDirty forwards through a mutable reference.
let syncController: SyncController | null = null
let cloud: CloudSdk | null = null

// Only for signed-in users of a build with cloud sync: there is nowhere else to send it.
const problems = createProblemReporter(async (uid, problem) => cloud?.sendProblem(uid, problem))

const session = createSession({
  storage,
  deviceLanguages: navigator.languages,
  onDirty: () => syncController?.notifyLocalChange(),
  onSaveError: (error) => {
    console.error('[Tollab] Failed to save data', error)
    notifySaveError(error)
    if (!(error instanceof UnreadableDataError)) problems.report('save-failed', error)
    // Data of a newer version is not a fault: this tab only has to be reloaded.
    else if (error.reason === 'damaged') problems.report('save-unreadable')
  },
})

// Cloud sync is optional: only wired when a Firebase config was built in.
const firebaseConfig = firebaseConfigFromEnv()
if (firebaseConfig) {
  cloud = createLazyCloud({
    storage,
    load: async () => (await import('@/services/firebase/cloud')).openCloud(firebaseConfig),
    whenIdle: (run) => {
      // Safari has no requestIdleCallback.
      if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2000 })
      else setTimeout(run, 200)
    },
  })
  syncController = createSyncController({
    session,
    storage,
    clientId: ensureClientId(storage),
    auth: cloud.auth,
    createBackend: cloud.createBackend,
    onProblem: problems.report,
  })
  cloud.auth.onChange((user) => problems.setUser(user?.uid ?? null))
}

// The assistant is optional too. Its gate on another site answers only students
// who are signed in with Google, so without cloud sync there is no way to use it.
let assistant: AssistantController | null = null
if (import.meta.env.VITE_ASSISTANT_URL) {
  const url: string = import.meta.env.VITE_ASSISTANT_URL
  const ownServer = url.startsWith('/')
  const { auth, passes: marks } = cloud ?? {}
  if (ownServer || (auth && marks)) {
    const passes =
      ownServer || !auth || !marks
        ? null
        : createPasses(marks, () => auth.currentUser()?.uid ?? null)
    assistant = createAssistantController({
      session,
      storage,
      client: createAssistantClient({
        url,
        ...(passes ? { pass: passes.get } : {}),
        onLeft: (left) => assistant?.store.setState({ left }),
      }),
      readFile,
      openCatalog: async () => {
        const { createCourseCatalog } = await import('./services/assistant/courseCatalog')
        return createCourseCatalog()
      },
      needsSignIn: !ownServer,
      onTurnOff: () => void passes?.revoke().catch(() => {}),
    })
  }
}

// Apply the persisted theme and style before first paint to avoid a flash of wrong ones.
document.documentElement.dataset.theme = shownTheme(
  session.appStore.getState().data.settings,
  window.matchMedia(DEVICE_DARK_QUERY).matches,
)

document.documentElement.dataset.style = session.style.getState().style

// Never lose the debounce window on tab close / reload.
const flushAll = () => {
  session.flush()
  void syncController?.flush()
}
const syncFromOtherTab = () => {
  session.syncFromOtherTab()
  assistant?.syncFromOtherTab()
}
window.addEventListener('beforeunload', flushAll)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushAll()
  else syncFromOtherTab() // a frozen tab misses storage events
})
// Fired only for changes made by other tabs.
window.addEventListener('storage', (event) => {
  if (event.key === null || event.key.startsWith('tollab:v3:')) syncFromOtherTab()
})

// The other languages load on demand. Waiting keeps the page from starting in English.
await session.language.getState().open()
showDirection(session.language.getState().language)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary onError={(error) => problems.report('crash', error)}>
      <Providers session={session} syncController={syncController} assistant={assistant}>
        <App />
      </Providers>
    </ErrorBoundary>
  </StrictMode>,
)
