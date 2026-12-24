import { createLazyCloud, type CloudSdk } from './lazyCloud'
import type { AuthUser } from './auth'
import { createMemoryStorage } from '@/services/storage/localStore'
import { STORAGE_KEYS } from '@/services/storage/keys'
import { createFakeBackend } from '@/services/sync/fakeBackend'

const USER: AuthUser = { uid: 'u1', email: 'me@technion.ac.il' }

function fakeSdk(initial: AuthUser | null) {
  let user = initial
  const listeners = new Set<(u: AuthUser | null) => void>()
  const set = (next: AuthUser | null) => {
    user = next
    listeners.forEach((l) => l(user))
  }
  const sdk: CloudSdk = {
    auth: {
      currentUser: () => user,
      onChange: (cb) => {
        listeners.add(cb)
        cb(user)
        return () => listeners.delete(cb)
      },
      signIn: async () => set(USER),
      signOut: async () => set(null),
    },
    passes: { open: async () => user?.uid ?? null, close: vi.fn(async () => {}) },
    createBackend: () => createFakeBackend(),
    sendProblem: vi.fn(async () => {}),
  }
  return sdk
}

function setup(options: { marker?: string; user?: AuthUser | null } = {}) {
  const storage = createMemoryStorage()
  if (options.marker) storage.setItem(STORAGE_KEYS.SIGNED_IN, options.marker)
  const load = vi.fn(async () => fakeSdk(options.user ?? null))
  let idle: (() => void) | null = null
  const cloud = createLazyCloud({ storage, load, whenIdle: (run) => (idle = run), retryMs: 100 })
  return { storage, load, cloud, runIdle: () => idle?.(), hasIdleWork: () => idle !== null }
}

describe('createLazyCloud', () => {
  it('does not download anything when the browser is known to be signed out', () => {
    const { load, hasIdleWork } = setup({ marker: '0' })
    expect(hasIdleWork()).toBe(false)
    expect(load).not.toHaveBeenCalled()
  })

  it('restores a session that an older version started, which left no marker', async () => {
    const { cloud, storage, load, runIdle } = setup({ user: USER })
    const seen: (AuthUser | null)[] = []
    cloud.auth.onChange((u) => seen.push(u))
    expect(load).not.toHaveBeenCalled() // the page draws first
    runIdle()
    await vi.waitFor(() => expect(seen).toEqual([USER]))
    expect(storage.getItem(STORAGE_KEYS.SIGNED_IN)).toBe('1')
  })

  it('remembers a signed-out browser after the first check', async () => {
    const { storage, runIdle } = setup()
    runIdle()
    await vi.waitFor(() => expect(storage.getItem(STORAGE_KEYS.SIGNED_IN)).toBe('0'))
  })

  it('downloads once for prepare and sign-in, and reports the user', async () => {
    const { cloud, storage, load } = setup({ marker: '0' })
    const seen: (AuthUser | null)[] = []
    cloud.auth.onChange((u) => seen.push(u))
    cloud.auth.prepare?.()
    await cloud.auth.signIn()
    expect(load).toHaveBeenCalledTimes(1)
    expect(seen.at(-1)).toEqual(USER)
    expect(cloud.auth.currentUser()).toEqual(USER)
    expect(storage.getItem(STORAGE_KEYS.SIGNED_IN)).toBe('1')
    expect(cloud.createBackend('u1')).toBeDefined()
    await cloud.sendProblem('u1', { kind: 'crash', code: 'Error', where: '' })

    await cloud.auth.signOut()
    expect(storage.getItem(STORAGE_KEYS.SIGNED_IN)).toBe('0')
  })

  it('stops reporting to a listener that unsubscribed before the download finished', async () => {
    const { cloud } = setup({ marker: '0' })
    const listener = vi.fn()
    cloud.auth.onChange(listener)()
    await cloud.auth.signIn()
    expect(listener).not.toHaveBeenCalled()
  })

  it('surfaces a failed download on sign-in and tries again next time', async () => {
    const { cloud, load } = setup({ marker: '0' })
    load.mockRejectedValueOnce(new Error('offline'))
    await expect(cloud.auth.signIn()).rejects.toThrow('offline')
    await cloud.auth.signIn()
    expect(cloud.auth.currentUser()).toEqual(USER)
  })

  it('keeps trying in the background for a signed-in browser that starts offline', async () => {
    vi.useFakeTimers()
    try {
      const { cloud, load, runIdle } = setup({ marker: '1', user: USER })
      load.mockRejectedValueOnce(new Error('offline'))
      runIdle()
      await vi.advanceTimersByTimeAsync(50)
      expect(cloud.auth.currentUser()).toBeNull()
      await vi.advanceTimersByTimeAsync(100)
      expect(cloud.auth.currentUser()).toEqual(USER)
    } finally {
      vi.useRealTimers()
    }
  })

  it('downloads nothing for a pass when the browser is known to be signed out', async () => {
    const { cloud, load } = setup({ marker: '0' })
    await expect(cloud.passes.open('m')).resolves.toBeNull()
    await cloud.passes.close()
    expect(load).not.toHaveBeenCalled()
  })

  it('opens a pass in a signed-in browser without waiting for a quiet moment', async () => {
    const { cloud, load } = setup({ marker: '1', user: USER })
    await expect(cloud.passes.open('m')).resolves.toBe('u1')
    expect(load).toHaveBeenCalledTimes(1)
  })
})
