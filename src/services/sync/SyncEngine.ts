import { mergePayloads, type CloudPayload } from '@/domain/merge'
import { newId } from '@/domain/ids'
import type { CloudBackend, SyncHost, SyncStatus } from './backend'
import { buildCloudRecord, readCloudRecord, type NormalizedRecord } from './protocol'

export interface SyncEngineOptions {
  backend: CloudBackend
  host: SyncHost
  clientId: string
  debounceMs?: number
  onStatus?: (status: SyncStatus) => void
  now?: () => Date
  /** Attempts for the initial load before giving up (default 3). */
  loadAttempts?: number
  /** Base backoff between load retries, multiplied by the attempt number (default 400ms). */
  retryDelayMs?: number
  /** Injectable delay so tests can drive retries without real timers. */
  delayFn?: (ms: number) => Promise<void>
}

export interface SyncEngine {
  start(): Promise<void>
  stop(): void
  notifyLocalChange(): void
  flush(): Promise<void>
}

const WRITE_RING_SIZE = 20
/** Pause before trying a failed first load again; doubles up to the maximum. */
const RECONNECT_MS = 5_000
const RECONNECT_MAX_MS = 60_000

/**
 * A stable fingerprint of a payload's profile data — id + lastModified + whether
 * it carries data — independent of ordering and of the (device-local) active
 * profile. Used to decide whether a merge recovered something the remote lacked
 * and must be pushed back, without ping-ponging on ordering or active-profile.
 */
function profilesFingerprint(payload: CloudPayload): string {
  return [...payload.profiles]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => `${p.id}:${p.lastModified ?? ''}:${p.data ? '1' : '0'}`)
    .join(',')
}

/**
 * Drives cloud sync over a {@link CloudBackend}. On start it merges local and
 * cloud state (last-write-wins), applies + pushes the result, then subscribes.
 * Local changes push on a trailing debounce. Own writes are ignored on the way
 * back (by clientId or a recent-writeId ring), and remote applies never trigger
 * a push, so there is no echo loop.
 */
export function createSyncEngine(options: SyncEngineOptions): SyncEngine {
  const { backend, host, clientId } = options
  const debounceMs = options.debounceMs ?? 750
  const now = options.now ?? (() => new Date())
  const loadAttempts = Math.max(1, options.loadAttempts ?? 3)
  const retryDelayMs = options.retryDelayMs ?? 400
  const delay =
    options.delayFn ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const setStatus = (status: SyncStatus) => options.onStatus?.(status)

  /** 'offline' when the browser reports no connection, else a generic 'error'. */
  const statusForError = (): SyncStatus =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error'

  const recentWriteIds: string[] = []
  let unsubscribe: (() => void) | null = null
  let pendingTimer: ReturnType<typeof setTimeout> | null = null
  let applyingRemote = false
  let stopped = false
  let lastAppliedPayload: string | null = null
  // Nothing may be written until the cloud copy has been read and understood.
  // Writing earlier would replace data this device has never seen.
  let mayWrite = false
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectMs = RECONNECT_MS

  const rememberWriteId = (writeId: string) => {
    recentWriteIds.push(writeId)
    if (recentWriteIds.length > WRITE_RING_SIZE) recentWriteIds.shift()
  }

  /** The record to work with, or null after pausing sync because it can't be read. */
  const readOrPause = (raw: unknown): NormalizedRecord | 'empty' | null => {
    const read = readCloudRecord(raw)
    if (read.status === 'newer' || read.status === 'damaged') {
      mayWrite = false
      setStatus(read.status === 'newer' ? 'outdated' : 'unreadable')
      return null
    }
    mayWrite = true
    return read.status === 'ok' ? read.record : 'empty'
  }

  const pushPayload = async (payload: CloudPayload): Promise<boolean> => {
    const writeId = newId()
    rememberWriteId(writeId)
    const record = buildCloudRecord(payload, clientId, writeId, now())
    setStatus('syncing')
    try {
      await backend.save(record)
      setStatus('synced')
      return true
    } catch {
      setStatus(statusForError())
      return false
    }
  }

  /**
   * Loads the remote record, retrying a bounded number of times with linear
   * backoff so a transient failure at startup (flaky connection, cold RTDB)
   * doesn't disable sync for the whole session. Throws only after the last
   * attempt fails, and bails immediately if the engine is stopped mid-retry.
   */
  const loadWithRetry = async (): Promise<unknown | null> => {
    let lastError: unknown
    for (let attempt = 1; attempt <= loadAttempts; attempt++) {
      try {
        return await backend.load()
      } catch (error) {
        lastError = error
        if (stopped || attempt === loadAttempts) break
        await delay(retryDelayMs * attempt)
        if (stopped) break
      }
    }
    throw lastError
  }

  const applyRemote = (payload: CloudPayload) => {
    applyingRemote = true
    try {
      host.applyRemotePayload(payload)
      lastAppliedPayload = JSON.stringify(payload)
    } finally {
      applyingRemote = false
    }
  }

  const handleRemote = (raw: unknown) => {
    const normalized = readOrPause(raw)
    if (normalized === null || normalized === 'empty') return
    // Echo suppression: ignore our own writes.
    if (normalized.clientId === clientId) return
    if (normalized.writeId && recentWriteIds.includes(normalized.writeId)) return

    // Merge with current local state (last-write-wins) instead of blindly
    // overwriting — otherwise an unpushed local edit or a local-only profile is
    // lost. Mirrors the reconciliation start() performs at login.
    const merged = mergePayloads(host.getLocalPayload(), normalized.payload, now())
    const serialized = JSON.stringify(merged)
    if (serialized === lastAppliedPayload) return
    applyRemote(merged)

    // If the merge kept profile data the remote lacked (newer or local-only),
    // push the union so it reaches the cloud. Own-write suppression prevents a
    // loop; the fingerprint ignores ordering + active profile so it can't ping-pong.
    if (profilesFingerprint(merged) !== profilesFingerprint(normalized.payload)) {
      void pushPayload(merged)
    }
  }

  const flush = async () => {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer)
      pendingTimer = null
    }
    if (mayWrite) await pushPayload(host.getLocalPayload())
  }

  const listen = () => {
    unsubscribe = backend.subscribe(handleRemote, () => {
      // The live listener was cancelled (permission/connection loss); reflect
      // that sync is no longer live rather than falsely holding 'synced'.
      if (!stopped) setStatus(statusForError())
    })
  }

  const connect = async (): Promise<void> => {
    setStatus('connecting')
    try {
      const raw = await loadWithRetry()
      if (stopped) return // torn down during the load round-trip
      const normalized = readOrPause(raw)
      if (normalized === null) {
        listen() // resume if another device replaces it with something readable
        return
      }
      const cloudPayload: CloudPayload =
        normalized === 'empty' ? { activeProfileId: null, profiles: [] } : normalized.payload
      const merged = mergePayloads(host.getLocalPayload(), cloudPayload, now())
      if (stopped) return // don't apply/push/subscribe after teardown (e.g. sign-out)
      applyRemote(merged)
      const ok = await pushPayload(merged)
      if (stopped) return
      listen()
      if (ok) setStatus('synced')
    } catch {
      // load() still failed after retries (network/permission) — surface it
      // instead of hanging on 'connecting', and never let it escape unhandled.
      if (stopped) return
      setStatus(statusForError())
      reconnectTimer = setTimeout(() => void connect(), reconnectMs)
      reconnectMs = Math.min(reconnectMs * 2, RECONNECT_MAX_MS)
    }
  }

  return {
    start: connect,

    stop() {
      stopped = true
      mayWrite = false
      if (reconnectTimer !== null) clearTimeout(reconnectTimer)
      if (unsubscribe) {
        unsubscribe()
        unsubscribe = null
      }
      if (pendingTimer !== null) {
        clearTimeout(pendingTimer)
        pendingTimer = null
      }
      setStatus('idle')
    },

    notifyLocalChange() {
      if (applyingRemote || !mayWrite) return
      if (pendingTimer !== null) clearTimeout(pendingTimer)
      pendingTimer = setTimeout(() => {
        pendingTimer = null
        if (mayWrite) void pushPayload(host.getLocalPayload())
      }, debounceMs)
    },

    flush,
  }
}
