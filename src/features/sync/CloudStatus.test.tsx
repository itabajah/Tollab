import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CloudStatus } from './CloudStatus'
import { SyncProvider } from '@/hooks/syncContext'
import { ToastProvider } from '@/components/ui/Toast'
import { ConfirmProvider } from '@/components/ui/ConfirmProvider'
import { createSyncController } from '@/store/syncController'
import { createSession, type Session } from '@/store/session'
import { SessionProvider } from '@/hooks/session'
import { createFakeBackend } from '@/services/sync/fakeBackend'
import type { AuthService, AuthUser } from '@/services/firebase/auth'
import { addUnreadableCopy, createMemoryStorage } from '@/services/storage/localStore'

const NOW = new Date('2026-07-04T12:00:00Z')

function makeFakeAuth() {
  let user: AuthUser | null = null
  const listeners = new Set<(u: AuthUser | null) => void>()
  const auth: AuthService = {
    currentUser: () => user,
    onChange: (cb) => {
      listeners.add(cb)
      cb(user)
      return () => listeners.delete(cb)
    },
    signIn: async () => {
      user = { uid: 'u1', email: 'me@technion.ac.il' }
      listeners.forEach((l) => l(user))
    },
    signOut: async () => {
      user = null
      listeners.forEach((l) => l(user))
    },
  }
  return auth
}

function renderWithController(
  controller: ReturnType<typeof createSyncController> | null,
  session: Session = createSession({ storage: createMemoryStorage(), now: () => NOW }),
) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <SessionProvider session={session}>
          <SyncProvider controller={controller}>
            <CloudStatus />
          </SyncProvider>
        </SessionProvider>
      </ConfirmProvider>
    </ToastProvider>,
  )
}

function makeController() {
  const storage = createMemoryStorage()
  const session = createSession({ storage, now: () => NOW })
  return createSyncController({
    session,
    storage,
    clientId: 'c',
    auth: makeFakeAuth(),
    now: () => NOW,
    createBackend: () => createFakeBackend(),
  })
}

describe('CloudStatus', () => {
  it('shows an unavailable message when there is no controller', () => {
    renderWithController(null)
    expect(screen.getByText(/unavailable in this build/i)).toBeInTheDocument()
  })

  it('offers Google sign-in when disconnected, and shows the email after connecting', async () => {
    const user = userEvent.setup()
    renderWithController(makeController())
    const button = screen.getByRole('button', { name: /sign in with google/i })
    await user.click(button)
    expect(await screen.findByText('me@technion.ac.il')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument()
  })

  it('disconnects back to the signed-out state', async () => {
    const user = userEvent.setup()
    renderWithController(makeController())
    await user.click(screen.getByRole('button', { name: /sign in with google/i }))
    await user.click(await screen.findByRole('button', { name: 'Disconnect' }))
    await user.click(screen.getByRole('button', { name: 'Keep a copy' }))
    expect(screen.getByRole('button', { name: /sign in with google/i })).toBeInTheDocument()
  })

  it('surfaces a failed sign-out with an error toast (no unhandled rejection)', async () => {
    const user = userEvent.setup()
    const storage = createMemoryStorage()
    const session = createSession({ storage, now: () => NOW })
    let current: AuthUser | null = null
    const listeners = new Set<(u: AuthUser | null) => void>()
    const auth: AuthService = {
      currentUser: () => current,
      onChange: (cb) => {
        listeners.add(cb)
        cb(current)
        return () => listeners.delete(cb)
      },
      signIn: async () => {
        current = { uid: 'u1', email: 'me@technion.ac.il' }
        listeners.forEach((l) => l(current))
      },
      signOut: async () => {
        throw new Error('network down')
      },
    }
    const controller = createSyncController({
      session,
      storage,
      clientId: 'c',
      auth,
      now: () => NOW,
      delayFn: async () => {},
      createBackend: () => createFakeBackend(),
    })
    renderWithController(controller)

    await user.click(screen.getByRole('button', { name: /sign in with google/i }))
    await user.click(await screen.findByRole('button', { name: 'Disconnect' }))
    await user.click(screen.getByRole('button', { name: 'Keep a copy' }))
    expect(await screen.findByText(/couldn.t sign out/i)).toBeInTheDocument()
  })

  it('says so when the browser blocked the Google window', async () => {
    const storage = createMemoryStorage()
    const controller = createSyncController({
      session: createSession({ storage, now: () => NOW }),
      storage,
      clientId: 'c',
      auth: {
        currentUser: () => null,
        onChange: () => () => {},
        signIn: () => Promise.reject(Object.assign(new Error(), { code: 'auth/popup-blocked' })),
        signOut: async () => {},
      },
      createBackend: () => createFakeBackend(),
    })
    renderWithController(controller)
    await userEvent.click(screen.getByRole('button', { name: /sign in with google/i }))
    expect(await screen.findByText(/allow pop-ups/i)).toBeInTheDocument()
  })

  it('explains why sync is paused and what to do', async () => {
    const user = userEvent.setup()
    const controller = makeController()
    renderWithController(controller)
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    act(() => controller.store.getState().setStatus('outdated'))
    expect(screen.getByText(/reload this page/i)).toBeInTheDocument()
  })

  it('replaces an unreadable cloud copy only after asking', async () => {
    const user = userEvent.setup()
    const controller = makeController()
    const replaceCloud = vi.spyOn(controller, 'replaceCloud')
    renderWithController(controller)
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    act(() => controller.store.getState().setStatus('unreadable'))
    await user.click(screen.getByRole('button', { name: /replace cloud copy/i }))
    expect(replaceCloud).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Replace' }))
    expect(replaceCloud).toHaveBeenCalledTimes(1)
  })

  it('asks before disconnecting, and Cancel leaves everything as it was', async () => {
    const user = userEvent.setup()
    const controller = makeController()
    renderWithController(controller)
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await user.click(await screen.findByRole('button', { name: 'Disconnect' }))
    expect(screen.getByRole('dialog', { name: /keep a copy/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(controller.store.getState().userEmail).not.toBeNull()
  })

  it('removes the data from this device when asked to', async () => {
    const user = userEvent.setup()
    const controller = makeController()
    renderWithController(controller)
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await user.click(await screen.findByRole('button', { name: 'Disconnect' }))
    await user.click(screen.getByRole('button', { name: 'Remove it' }))
    expect(await screen.findByText(/removed from this device/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sign in with google/i })).toBeInTheDocument()
  })

  it('says why nothing was removed, and stays connected', async () => {
    const user = userEvent.setup()
    const controller = makeController()
    vi.spyOn(controller, 'signOutAndForget').mockResolvedValue('notSynced')
    renderWithController(controller)
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await user.click(await screen.findByRole('button', { name: 'Disconnect' }))
    await user.click(screen.getByRole('button', { name: 'Remove it' }))
    expect(await screen.findByText(/not everything is in the cloud/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep a copy' })).toBeInTheDocument()
  })

  it('warns that data that can’t be read is only on this device', async () => {
    const user = userEvent.setup()
    const storage = createMemoryStorage()
    addUnreadableCopy(storage, 'p', 'damaged')
    renderWithController(makeController(), createSession({ storage, now: () => NOW }))
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await user.click(await screen.findByRole('button', { name: 'Disconnect' }))
    expect(screen.getByText(/deletes it for good/i)).toBeInTheDocument()
  })
})
