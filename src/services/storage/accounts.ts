import { accountStashKey, profileKey, STORAGE_KEYS } from './keys'
import { loadProfiles, type StorageLike } from './localStore'

/**
 * Keeps the data of different accounts in one browser apart. The live profile
 * keys always belong to one account, the owner. When another account signs in,
 * the owner's data is stashed whole and comes back when they sign in again.
 */
export function loadSyncOwner(storage: StorageLike): string | null {
  return storage.getItem(STORAGE_KEYS.SYNC_OWNER)
}

const SHARED_KEYS = [STORAGE_KEYS.PROFILES, STORAGE_KEYS.ACTIVE, STORAGE_KEYS.UNREADABLE]

function liveKeys(storage: StorageLike): string[] {
  return [...SHARED_KEYS, ...loadProfiles(storage).map((p) => profileKey(p.id))]
}

/**
 * Makes `uid` the owner of the live data. Data without an owner (saved before
 * the first sign-in) becomes theirs. Returns true when the live data was swapped
 * and must be read again. Throws, changing nothing, when storage has no room.
 */
export function claimStorage(storage: StorageLike, uid: string): boolean {
  const owner = loadSyncOwner(storage)
  if (owner === uid) return false
  if (owner === null) {
    storage.setItem(STORAGE_KEYS.SYNC_OWNER, uid)
    return false
  }

  const keys = liveKeys(storage)
  const live = Object.fromEntries(keys.map((key) => [key, storage.getItem(key)]))
  storage.setItem(accountStashKey(owner), JSON.stringify(live))
  for (const key of keys) storage.removeItem(key)

  const stash = storage.getItem(accountStashKey(uid))
  if (stash !== null) {
    for (const [key, raw] of Object.entries(JSON.parse(stash) as Record<string, string | null>)) {
      if (raw !== null) storage.setItem(key, raw)
    }
    storage.removeItem(accountStashKey(uid))
  }
  storage.setItem(STORAGE_KEYS.SYNC_OWNER, uid)
  return true
}
