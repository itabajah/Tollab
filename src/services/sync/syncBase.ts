import type { CloudPayload } from '@/domain/merge'
import { syncBaseKey } from '@/services/storage/keys'
import type { StorageLike } from '@/services/storage/localStore'
import { cloudPayloadSchema } from './protocol'

/**
 * The "base" of the sync merge: the last cloud copy merged into this browser's
 * data, per account. Losing it is safe (the next merge is a union, so nothing
 * is lost, but a deletion made meanwhile can come back).
 */
export function loadSyncBase(storage: StorageLike, uid: string): CloudPayload | null {
  try {
    const result = cloudPayloadSchema.safeParse(
      JSON.parse(storage.getItem(syncBaseKey(uid)) ?? 'null'),
    )
    return result.success ? result.data : null
  } catch {
    return null
  }
}

export function saveSyncBase(storage: StorageLike, uid: string, payload: CloudPayload): void {
  storage.setItem(syncBaseKey(uid), JSON.stringify(payload))
}

export function clearSyncBase(storage: StorageLike, uid: string): void {
  storage.removeItem(syncBaseKey(uid))
}
