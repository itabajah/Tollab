import type { CloudPayload } from '@/domain/merge'
import type { CloudRecordV3 } from './protocol'

/** The storage transport the sync engine drives (RTDB in prod, a fake in tests). */
export interface CloudBackend {
  load(): Promise<unknown | null>
  /**
   * Compare-and-swap write. `change` gets the current cloud value and returns the
   * record to store, or undefined to leave the cloud as it is. It can run more
   * than once (and first with null, before the real value is known), so it must
   * be free of side effects other than recording its latest outcome.
   */
  update(change: (current: unknown) => CloudRecordV3 | undefined): Promise<void>
  /**
   * Subscribes to remote changes; returns an unsubscribe function. `onError` is
   * invoked if the backend cancels the subscription (e.g. permission revoked or
   * connection lost) so the engine can reflect that sync is no longer live
   * instead of silently reporting 'synced' forever.
   */
  subscribe(onValue: (raw: unknown) => void, onError?: (error: unknown) => void): () => void
}

export type SyncStatus =
  | 'idle'
  | 'connecting'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'
  /** Paused: the cloud holds data from a newer version of the app. */
  | 'outdated'
  /** Paused: the cloud holds data that can't be read. */
  | 'unreadable'

/** The bridge between the sync engine and the app's local state. */
export interface SyncHost {
  getLocalPayload(): CloudPayload
  applyRemotePayload(payload: CloudPayload): void
  /** The last cloud copy merged into this browser's data; null when unknown. */
  loadBase(): CloudPayload | null
  saveBase(payload: CloudPayload): void
  /** Sets a cloud value aside before the user replaces it. Throws if it can't. */
  keepCloudCopy(raw: unknown): void
}
