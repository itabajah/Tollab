import { mergePayloads, samePayload, type CloudPayload } from '@/domain/merge'
import { newId } from '@/domain/ids'
import { SUPPORTED_DATA_VERSION } from '@/domain/model'
import type { CloudBackend, SyncHost, SyncStatus } from './backend'
import {
  buildCloudRecord,
  readCloudRecord,
  type CloudRecordV3,
  type NormalizedRecord,
} from './protocol'

export interface SyncEngineOptions {
  backend: CloudBackend
  host: SyncHost
  clientId: string
  debounceMs?: number
  onStatus?: (status: SyncStatus) => void
  /** Something the maintainer should know of, not a connection that comes and goes. */
  onProblem?: (kind: 'sync-failed' | 'sync-unreadable', error?: unknown) => void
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
  /**
   * Pushes, then reads the cloud again and compares. Resolves with this browser's
   * data when the cloud holds all of it, and with null when that isn't certain.
   */
  confirmInCloud(): Promise<CloudPayload | null>
  /** The user's way out of 'unreadable': keeps a copy of the cloud value, then replaces it. */
  replaceCloud(): Promise<void>
}

/** Pause before trying again after a failure; doubles up to the maximum. */
const RETRY_MS = 5_000
const RETRY_MAX_MS = 60_000
/** Failures in a row that make a problem. By then at least 15 seconds have passed. */
const PROBLEM_AFTER = 3

const EMPTY: CloudPayload = { activeProfileId: null, profiles: [] }

/** A profile that can't be read here must not reach the cloud as an empty one. */
function readableOnly(payload: CloudPayload): CloudPayload {
  return { ...payload, profiles: payload.profiles.filter((p) => p.data !== null) }
}

/**
 * Keeps local data and one cloud record in step over a {@link CloudBackend}.
 *
 * Both directions are the same three-way merge against the "base": the last
 * cloud copy already merged into this browser. Writes are compare-and-swap, so a
 * device that writes at the same moment is merged with, not overwritten. Nothing
 * is written before the cloud copy has been read and understood.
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

  const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false
  /** 'offline' when the browser reports no connection, else a generic 'error'. */
  const statusForError = (): SyncStatus => (isOffline() ? 'offline' : 'error')

  let unsubscribe: (() => void) | null = null
  let pushTimer: ReturnType<typeof setTimeout> | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let retryMs = RETRY_MS
  let failures = 0
  let applyingRemote = false
  let stopped = false
  // Nothing may be written until the cloud copy has been read and understood.
  // Writing earlier would replace data this device has never seen.
  let mayWrite = false
  let pushing: Promise<void> | null = null
  let pushAgain = false
  /** Counts remote updates, to notice one that arrived while a push was under way. */
  let remoteUpdates = 0
  /** The write that the latest of them came from. */
  let latestRemote: string | null = null

  const retryLater = (action: () => Promise<void>) => {
    if (retryTimer !== null) clearTimeout(retryTimer)
    retryTimer = setTimeout(() => {
      retryTimer = null
      void action()
    }, retryMs)
    retryMs = Math.min(retryMs * 2, RETRY_MAX_MS)
  }

  const fail = (error: unknown) => {
    setStatus(statusForError())
    if (isOffline()) return
    failures += 1
    if (failures === PROBLEM_AFTER) options.onProblem?.('sync-failed', error)
  }

  const pause = (status: 'newer' | 'damaged') => {
    mayWrite = false
    if (status === 'damaged') options.onProblem?.('sync-unreadable')
    setStatus(status === 'newer' ? 'outdated' : 'unreadable')
  }

  /**
   * Loads the remote record, retrying a bounded number of times with linear
   * backoff so a transient failure at startup (flaky connection, cold RTDB)
   * doesn't show up as an error. Throws only after the last attempt fails, and
   * bails immediately if the engine is stopped mid-retry.
   */
  const loadWithRetry = async (): Promise<unknown> => {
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

  /** Merges a cloud payload into this browser's data and returns the result. */
  const absorb = (
    payload: CloudPayload,
    base: CloudPayload | null,
    cloudDeletes: boolean,
    cloudDataVersion?: number,
  ): CloudPayload => {
    const merged = mergePayloads(host.getLocalPayload(), payload, now(), {
      base,
      cloudDeletes,
      ...(cloudDataVersion === undefined ? {} : { cloudDataVersion }),
    })
    applyingRemote = true
    try {
      host.applyRemotePayload(merged)
    } finally {
      applyingRemote = false
    }
    return merged
  }

  /** Takes in a cloud record; true when this browser has something the cloud lacks. */
  const absorbRecord = (record: NormalizedRecord): boolean => {
    const merged = absorb(
      record.payload,
      host.loadBase(),
      record.parentWriteId !== null,
      record.dataVersion,
    )
    host.saveBase(record.payload)
    return !samePayload(readableOnly(merged), record.payload)
  }

  const pushOnce = async () => {
    const local = host.getLocalPayload()
    const base = host.loadBase()
    if (base !== null && samePayload(readableOnly(local), base)) {
      setStatus('synced')
      return
    }

    // The outcome of the latest run of the update callback.
    let merged: CloudPayload = local
    let cloud: CloudPayload = EMPTY
    let parent: string | null = null
    let unreadable: 'newer' | 'damaged' | null = null
    const change = (raw: unknown): CloudRecordV3 | undefined => {
      const read = readCloudRecord(raw)
      unreadable = read.status === 'newer' || read.status === 'damaged' ? read.status : null
      if (unreadable !== null) return undefined
      const current = read.status === 'ok' ? read.record : null
      parent = current?.writeId ?? null
      merged = mergePayloads(local, current?.payload ?? EMPTY, now(), {
        base,
        cloudDeletes: current !== null && current.parentWriteId !== null,
        ...(current === null ? {} : { cloudDataVersion: current.dataVersion }),
      })
      cloud = { ...readableOnly(merged), olderWrite: current?.payload.olderWrite }
      if (cloud.profiles.length === 0) return undefined
      if (current !== null && samePayload(cloud, current.payload)) return undefined
      return buildCloudRecord(cloud, clientId, newId(), now(), current?.writeId ?? '')
    }

    setStatus(isOffline() ? 'offline' : 'syncing')
    const updatesBefore = remoteUpdates
    await backend.update(change)
    if (stopped) return
    if (unreadable !== null) {
      pause(unreadable)
      return
    }
    // Edits made while the write was under way are measured against what was sent.
    absorb(merged, local, true)
    // A remote update that came in after this write already recorded a newer base.
    // One that came before it is the write this one was built on.
    const isLatest = updatesBefore === remoteUpdates || (parent !== null && latestRemote === parent)
    if (isLatest) host.saveBase(cloud)
    setStatus('synced')
  }

  /** Runs one push at a time; a request during a push leads to one more. */
  const push = (): Promise<void> => {
    if (pushing !== null) {
      pushAgain = true
      return pushing
    }
    pushing = (async () => {
      try {
        do {
          pushAgain = false
          await pushOnce()
        } while (pushAgain && mayWrite && !stopped)
        retryMs = RETRY_MS
        failures = 0
      } catch (error) {
        if (stopped) return
        fail(error)
        retryLater(async () => {
          if (mayWrite) await push()
        })
      } finally {
        pushing = null
      }
    })()
    return pushing
  }

  const handleRemote = (raw: unknown) => {
    if (stopped) return
    const read = readCloudRecord(raw)
    if (read.status === 'empty') return
    if (read.status !== 'ok') {
      pause(read.status)
      return
    }
    const resuming = !mayWrite
    mayWrite = true
    // Own writes come back too; the push that made them takes care of them. (All
    // tabs of a browser share a client id, and share the data in storage.) Not
    // those of an older app in another tab, which drop what it doesn't know.
    const isOwn =
      read.record.clientId === clientId && read.record.dataVersion >= SUPPORTED_DATA_VERSION
    if (isOwn && !resuming) return
    remoteUpdates += 1
    latestRemote = read.record.writeId
    try {
      if (absorbRecord(read.record)) void push()
      else if (pushing === null) setStatus('synced')
    } catch {
      setStatus('error') // couldn't store it here; the next push merges it again
    }
  }

  const connect = async (): Promise<void> => {
    setStatus('connecting')
    try {
      const read = readCloudRecord(await loadWithRetry())
      if (stopped) return // torn down during the load round-trip (e.g. sign-out)
      if (read.status === 'newer' || read.status === 'damaged') pause(read.status)
      else mayWrite = true
      const unpushed = read.status === 'ok' ? absorbRecord(read.record) : read.status === 'empty'
      // Listen even while paused: another device may store something readable.
      unsubscribe ??= backend.subscribe(handleRemote, (error) => {
        // The live listener was cancelled (permission/connection loss); reflect
        // that sync is no longer live rather than falsely holding 'synced'.
        if (stopped) return
        setStatus(statusForError())
        // Firebase reconnects by itself, so a cancelled listener is not a lost connection.
        options.onProblem?.('sync-failed', error)
      })
      if (!mayWrite) return
      if (unpushed) await push()
      else setStatus('synced')
    } catch (error) {
      // load() still failed after retries (network/permission) — surface it
      // instead of hanging on 'connecting', and never let it escape unhandled.
      if (stopped) return
      fail(error)
      retryLater(connect)
    }
  }

  const clearPushTimer = () => {
    if (pushTimer !== null) clearTimeout(pushTimer)
    pushTimer = null
  }

  return {
    start: connect,

    stop() {
      stopped = true
      mayWrite = false
      unsubscribe?.()
      unsubscribe = null
      clearPushTimer()
      if (retryTimer !== null) clearTimeout(retryTimer)
      setStatus('idle')
    },

    notifyLocalChange() {
      if (applyingRemote || !mayWrite) return
      clearPushTimer()
      pushTimer = setTimeout(() => {
        pushTimer = null
        if (mayWrite) void push()
      }, debounceMs)
    },

    async flush() {
      clearPushTimer()
      if (mayWrite) await push()
    },

    async confirmInCloud() {
      clearPushTimer()
      if (!mayWrite || isOffline()) return null
      await push()
      const read = readCloudRecord(await backend.load())
      if (stopped || read.status !== 'ok') return null
      const local = host.getLocalPayload()
      const readable = local.profiles.every((p) => p.data !== null)
      return readable && samePayload(local, read.record.payload) ? local : null
    },

    async replaceCloud() {
      const read = readCloudRecord(await backend.load())
      if (stopped || read.status !== 'damaged') return
      const local = readableOnly(host.getLocalPayload())
      if (local.profiles.length === 0) return
      await backend.update((raw) => {
        if (readCloudRecord(raw).status === 'newer') return undefined
        if (raw !== null) host.keepCloudCopy(raw)
        return buildCloudRecord(local, clientId, newId(), now(), '')
      })
      if (stopped) return
      mayWrite = true
      host.saveBase(local)
      setStatus('synced')
    },
  }
}
