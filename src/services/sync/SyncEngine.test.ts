import { createSyncEngine } from './SyncEngine'
import { createFakeBackend } from './fakeBackend'
import { buildCloudRecord } from './protocol'
import type { SyncHost } from './backend'
import { appDataSchema, type AppData } from '@/domain/model'
import type { CloudPayload } from '@/domain/merge'

const NOW = new Date('2026-07-04T12:00:00Z')

function data(name: string): AppData {
  return appDataSchema.parse({
    semesters: [{ id: 's1', name }],
    settings: {},
    lastModified: NOW.toISOString(),
  })
}

function payloadWith(id: string, name: string): CloudPayload {
  return {
    activeProfileId: id,
    profiles: [{ id, name, lastModified: NOW.toISOString(), data: data('Spring 2026') }],
  }
}

/** A controllable SyncHost whose local payload can be swapped between calls. */
function makeHost(initial: CloudPayload) {
  let local = initial
  const applied: CloudPayload[] = []
  let base: CloudPayload | null = null
  const cloudCopies: unknown[] = []
  const host: SyncHost = {
    getLocalPayload: () => local,
    applyRemotePayload: (p) => {
      applied.push(p)
      local = p
    },
    loadBase: () => base,
    saveBase: (p) => (base = p),
    keepCloudCopy: (raw) => cloudCopies.push(raw),
  }
  return { host, applied, cloudCopies, setLocal: (p: CloudPayload) => (local = p) }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createSyncEngine', () => {
  it('on start, merges + pushes local and subscribes', async () => {
    const backend = createFakeBackend()
    const { host, applied } = makeHost(payloadWith('a', 'Alpha'))
    const engine = createSyncEngine({ backend, host, clientId: 'me', now: () => NOW })

    await engine.start()

    expect(backend.saved).toHaveLength(1)
    expect(backend.saved[0]!.payload.profiles[0]!.id).toBe('a')
    expect(applied).toHaveLength(1) // merged payload applied once
  })

  it('debounces rapid local changes into a single push', async () => {
    vi.useFakeTimers()
    const backend = createFakeBackend()
    const { host, setLocal } = makeHost(payloadWith('a', 'Alpha'))
    const engine = createSyncEngine({
      backend,
      host,
      clientId: 'me',
      debounceMs: 750,
      now: () => NOW,
    })
    await engine.start()
    backend.saved.length = 0 // ignore the start push

    setLocal(payloadWith('a', 'Renamed'))
    engine.notifyLocalChange()
    engine.notifyLocalChange()
    engine.notifyLocalChange()
    expect(backend.saved).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(750)
    expect(backend.saved).toHaveLength(1)
  })

  it('ignores an echoed own write (same clientId) — no apply, no re-push', async () => {
    const backend = createFakeBackend()
    const { host, applied } = makeHost(payloadWith('a', 'Alpha'))
    const engine = createSyncEngine({ backend, host, clientId: 'me', now: () => NOW })
    await engine.start()
    const appliedAfterStart = applied.length
    backend.saved.length = 0

    backend.emitRemote(buildCloudRecord(payloadWith('a', 'Echo'), 'me', 'w-echo', NOW))

    expect(applied).toHaveLength(appliedAfterStart) // not applied
    expect(backend.saved).toHaveLength(0) // not re-pushed
  })

  it('merges a genuine remote write with local state and propagates the recovered union', async () => {
    const backend = createFakeBackend()
    const { host, applied } = makeHost(payloadWith('a', 'Alpha'))
    const engine = createSyncEngine({ backend, host, clientId: 'me', now: () => NOW })
    await engine.start()
    const before = applied.length
    backend.saved.length = 0

    backend.emitRemote(
      buildCloudRecord(payloadWith('b', 'Remote'), 'someone-else', 'w-remote', NOW),
    )

    // Local-only 'a' is preserved alongside remote 'b' (not blindly overwritten).
    expect(applied).toHaveLength(before + 1)
    expect(applied[applied.length - 1]!.profiles.map((p) => p.id).sort()).toEqual(['a', 'b'])
    // The remote lacked 'a', so the union is pushed back so 'a' reaches the cloud.
    expect(backend.saved).toHaveLength(1)
    expect(backend.saved[0]!.payload.profiles.map((p) => p.id).sort()).toEqual(['a', 'b'])
  })

  it('applies a strictly-newer remote update without pushing back (no ping-pong)', async () => {
    const T1 = new Date('2026-07-04T12:00:00Z')
    const T2 = new Date('2026-07-04T13:00:00Z')
    const local: CloudPayload = {
      activeProfileId: 'a',
      profiles: [{ id: 'a', name: 'Local', lastModified: T1.toISOString(), data: data('S1') }],
    }
    const remote: CloudPayload = {
      activeProfileId: 'a',
      profiles: [{ id: 'a', name: 'Remote', lastModified: T2.toISOString(), data: data('S2') }],
    }
    const backend = createFakeBackend()
    const { host, applied } = makeHost(local)
    const engine = createSyncEngine({ backend, host, clientId: 'me', now: () => T2 })
    await engine.start()
    backend.saved.length = 0
    const before = applied.length

    backend.emitRemote(buildCloudRecord(remote, 'other', 'w-remote', T2))

    expect(applied).toHaveLength(before + 1)
    expect(applied[applied.length - 1]!.profiles[0]!.name).toBe('Remote') // newer wins
    expect(backend.saved).toHaveLength(0) // nothing local-only to recover → no push-back
  })

  it('goes to error status (not stuck on connecting) when the initial load keeps failing', async () => {
    const backend = createFakeBackend()
    backend.load = () => Promise.reject(new Error('network down'))
    const { host } = makeHost(payloadWith('a', 'Alpha'))
    const statuses: string[] = []
    const engine = createSyncEngine({
      backend,
      host,
      clientId: 'me',
      now: () => NOW,
      loadAttempts: 2,
      delayFn: async () => {},
      onStatus: (s) => statuses.push(s),
    })

    await expect(engine.start()).resolves.toBeUndefined() // no unhandled rejection
    expect(statuses[statuses.length - 1]).toBe('error')
  })

  it('retries a transient load failure and still starts sync (subscribe + push)', async () => {
    const backend = createFakeBackend()
    backend.setStored(buildCloudRecord(payloadWith('b', 'Beta'), 'other', 'w0', NOW))
    backend.failNextLoads(2) // first two loads throw, third succeeds
    const { host } = makeHost(payloadWith('a', 'Alpha'))
    const statuses: string[] = []
    const engine = createSyncEngine({
      backend,
      host,
      clientId: 'me',
      now: () => NOW,
      loadAttempts: 3,
      delayFn: async () => {},
      onStatus: (s) => statuses.push(s),
    })

    await engine.start()
    // Recovered: pushed the merged payload and reached 'synced' rather than 'error'.
    expect(backend.saved).toHaveLength(1)
    expect(statuses[statuses.length - 1]).toBe('synced')
  })

  it('flips off "synced" when the live subscription is cancelled (onError)', async () => {
    const backend = createFakeBackend()
    const { host } = makeHost(payloadWith('a', 'Alpha'))
    const statuses: string[] = []
    const engine = createSyncEngine({
      backend,
      host,
      clientId: 'me',
      now: () => NOW,
      onStatus: (s) => statuses.push(s),
    })
    await engine.start()
    expect(statuses[statuses.length - 1]).toBe('synced')

    backend.emitError(new Error('permission revoked'))
    expect(statuses[statuses.length - 1]).toBe('error')
  })

  it('reports "offline" instead of "error" when the browser is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    try {
      const backend = createFakeBackend()
      backend.load = () => Promise.reject(new Error('offline'))
      const { host } = makeHost(payloadWith('a', 'Alpha'))
      const statuses: string[] = []
      const engine = createSyncEngine({
        backend,
        host,
        clientId: 'me',
        now: () => NOW,
        loadAttempts: 1,
        delayFn: async () => {},
        onStatus: (s) => statuses.push(s),
      })
      await engine.start()
      expect(statuses[statuses.length - 1]).toBe('offline')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('flush() pushes immediately, cancelling any pending debounce', async () => {
    vi.useFakeTimers()
    const backend = createFakeBackend()
    const { host, setLocal } = makeHost(payloadWith('a', 'Alpha'))
    const engine = createSyncEngine({
      backend,
      host,
      clientId: 'me',
      debounceMs: 750,
      now: () => NOW,
    })
    await engine.start()
    backend.saved.length = 0

    await engine.flush() // nothing changed, nothing to send
    expect(backend.saved).toHaveLength(0)

    setLocal(payloadWith('a', 'Renamed'))
    engine.notifyLocalChange()
    await engine.flush()
    expect(backend.saved).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(750)
    expect(backend.saved).toHaveLength(1) // debounce was cancelled by flush
  })

  describe('never overwrites a cloud copy it has not read', () => {
    const start = (stored: unknown, options: { loadAttempts?: number } = {}) => {
      const backend = createFakeBackend()
      backend.setStored(stored)
      const statuses: string[] = []
      const { host, applied } = makeHost(payloadWith('a', 'Alpha'))
      const engine = createSyncEngine({
        backend,
        host,
        clientId: 'me',
        now: () => NOW,
        loadAttempts: options.loadAttempts ?? 1,
        delayFn: async () => {},
        onStatus: (s) => statuses.push(s),
      })
      return { backend, engine, statuses, applied }
    }
    const remote = buildCloudRecord(payloadWith('b', 'Remote'), 'other', 'w0', NOW)

    it('ignores a flush while still connecting', async () => {
      const { backend, engine } = start(remote)
      const starting = engine.start()
      await engine.flush() // tab closed during "Connecting…"
      expect(backend.saved).toHaveLength(0)
      await starting
    })

    it('holds edits back after a failed load, then connects again by itself', async () => {
      vi.useFakeTimers()
      const { backend, engine, statuses } = start(remote)
      backend.failNextLoads(1)
      await engine.start()
      engine.notifyLocalChange()
      await vi.advanceTimersByTimeAsync(1000)
      await engine.flush()
      expect(backend.saved).toHaveLength(0)
      expect(statuses.at(-1)).toBe('error')

      await vi.advanceTimersByTimeAsync(10_000)
      expect(statuses.at(-1)).toBe('synced')
      expect(
        backend.saved
          .at(-1)!
          .payload.profiles.map((p) => p.id)
          .sort(),
      ).toEqual(['a', 'b'])
    })

    it('stops trying to reconnect once stopped', async () => {
      vi.useFakeTimers()
      const { backend, engine, statuses } = start(remote)
      backend.failNextLoads(1)
      await engine.start()
      engine.stop()
      await vi.advanceTimersByTimeAsync(10_000)
      expect(statuses.at(-1)).toBe('idle')
      expect(backend.saved).toHaveLength(0)
    })

    it.each([
      ['newer', { ...remote, dataVersion: 99 }, 'outdated'],
      ['damaged', { v: 3, payload: 'junk' }, 'unreadable'],
    ])('pauses on %s cloud data and resumes when it is readable', async (_, raw, status) => {
      vi.useFakeTimers()
      const { backend, engine, statuses, applied } = start(raw)
      await engine.start()
      engine.notifyLocalChange()
      await vi.advanceTimersByTimeAsync(1000)
      await engine.flush()
      expect(backend.saved).toHaveLength(0)
      expect(statuses.at(-1)).toBe(status)

      backend.emitRemote(remote)
      await vi.advanceTimersByTimeAsync(0)
      expect(
        applied
          .at(-1)!
          .profiles.map((p) => p.id)
          .sort(),
      ).toEqual(['a', 'b'])
      expect(statuses.at(-1)).toBe('synced')
    })

    it('pauses when unreadable data arrives while already synced', async () => {
      const { backend, engine, statuses } = start(null)
      await engine.start()
      backend.saved.length = 0
      backend.emitRemote({ ...remote, dataVersion: 99 })
      await engine.flush()
      expect(backend.saved).toHaveLength(0)
      expect(statuses.at(-1)).toBe('outdated')
    })
  })

  it('tries a failed write again by itself', async () => {
    vi.useFakeTimers()
    const backend = createFakeBackend()
    const { host, setLocal } = makeHost(payloadWith('a', 'Alpha'))
    const statuses: string[] = []
    const engine = createSyncEngine({
      backend,
      host,
      clientId: 'me',
      now: () => NOW,
      onStatus: (s) => statuses.push(s),
    })
    await engine.start()
    const realUpdate = backend.update
    backend.update = () => Promise.reject(new Error('denied'))
    setLocal(payloadWith('a', 'Renamed'))
    await engine.flush()
    expect(statuses.at(-1)).toBe('error')

    backend.update = realUpdate
    await vi.advanceTimersByTimeAsync(5_000)
    expect(statuses.at(-1)).toBe('synced')
    expect(backend.saved.at(-1)!.payload.profiles[0]!.name).toBe('Renamed')
  })

  describe('replaceCloud', () => {
    const start = async (stored: unknown) => {
      const backend = createFakeBackend()
      backend.setStored(stored)
      const helper = makeHost(payloadWith('a', 'Alpha'))
      const engine = createSyncEngine({
        backend,
        host: helper.host,
        clientId: 'me',
        now: () => NOW,
      })
      await engine.start()
      return { backend, engine, ...helper }
    }

    it('replaces damaged data after keeping a copy, then syncs normally', async () => {
      const { backend, engine, cloudCopies, setLocal } = await start({ v: 2, junk: 1 })
      await engine.replaceCloud()
      expect(cloudCopies).toEqual([{ v: 2, junk: 1 }])
      expect(backend.saved.at(-1)!.payload.profiles[0]!.name).toBe('Alpha')
      setLocal(payloadWith('a', 'Renamed'))
      await engine.flush()
      expect(backend.saved.at(-1)!.payload.profiles[0]!.name).toBe('Renamed')
    })

    it('never replaces readable data or data from a newer version', async () => {
      for (const stored of [buildCloudRecord(payloadWith('a', 'Alpha'), 'x', 'w', NOW), { v: 9 }]) {
        const { backend, engine } = await start(stored)
        await engine.replaceCloud()
        expect(backend.saved).toHaveLength(0)
      }
    })
  })

  it('reports status transitions', async () => {
    const backend = createFakeBackend()
    const { host } = makeHost(payloadWith('a', 'Alpha'))
    const statuses: string[] = []
    const engine = createSyncEngine({
      backend,
      host,
      clientId: 'me',
      now: () => NOW,
      onStatus: (s) => statuses.push(s),
    })
    await engine.start()
    expect(statuses).toContain('connecting')
    expect(statuses[statuses.length - 1]).toBe('synced')
    engine.stop()
    expect(statuses[statuses.length - 1]).toBe('idle')
  })

  describe('onProblem', () => {
    const start = (backend: ReturnType<typeof createFakeBackend>) => {
      const onProblem = vi.fn()
      const { host } = makeHost(payloadWith('a', 'Alpha'))
      const engine = createSyncEngine({
        backend,
        host,
        clientId: 'me',
        now: () => NOW,
        loadAttempts: 1,
        onProblem,
      })
      return { engine, onProblem }
    }

    it('reports a sync that keeps failing once, but not one that recovers', async () => {
      vi.useFakeTimers()
      const recovering = createFakeBackend()
      recovering.failNextLoads(2)
      const good = start(recovering)
      const failing = createFakeBackend()
      failing.failNextLoads(6)
      const bad = start(failing)
      await Promise.all([good.engine.start(), bad.engine.start()])
      await vi.advanceTimersByTimeAsync(200_000)
      expect(good.onProblem).not.toHaveBeenCalled()
      expect(bad.onProblem).toHaveBeenCalledTimes(1)
      expect(bad.onProblem).toHaveBeenCalledWith('sync-failed', expect.any(Error))
    })

    it('reports a cancelled listener and unreadable cloud data', async () => {
      const cancelled = createFakeBackend()
      const first = start(cancelled)
      await first.engine.start()
      const error = new Error('permission_denied')
      cancelled.emitError(error)
      expect(first.onProblem).toHaveBeenCalledWith('sync-failed', error)

      const damaged = createFakeBackend()
      damaged.setStored({ v: 3, payload: 'junk' })
      const second = start(damaged)
      await second.engine.start()
      expect(second.onProblem).toHaveBeenCalledWith('sync-unreadable')
    })
  })
})
