import { accountStashKey, profileKey, STORAGE_KEYS, syncBaseKey } from './keys'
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

type Stored = Record<string, string | null>

/**
 * Other tabs see the changes one by one. The list of profiles goes first and comes
 * back last, so none of them finds a profile listed whose contents aren't there.
 */
function replaceKeys(storage: StorageLike, old: Stored, next: Stored): void {
  const list = STORAGE_KEYS.PROFILES
  storage.removeItem(list)
  for (const key of Object.keys(old)) storage.removeItem(key)
  for (const [key, raw] of Object.entries(next)) {
    if (raw !== null && key !== list) storage.setItem(key, raw)
  }
  if (typeof next[list] === 'string') storage.setItem(list, next[list])
}

/**
 * Makes `uid` the owner of the live data. Data without an owner (saved before
 * the first sign-in) becomes theirs. Returns true when the live data was swapped
 * and must be read again. Throws, with everything back as it was, when storage has
 * no room: half a swap would leave one account's data under the other's name.
 */
export function claimStorage(storage: StorageLike, uid: string): boolean {
  const owner = loadSyncOwner(storage)
  if (owner === uid) return false
  if (owner === null) {
    storage.setItem(STORAGE_KEYS.SYNC_OWNER, uid)
    return false
  }

  // Another person may be signing in: the chat is not theirs, and neither is the choice to use it.
  storage.removeItem(STORAGE_KEYS.ASSISTANT)
  // Only for this account's profiles. Its last cloud copy covers it when it returns.
  storage.removeItem(STORAGE_KEYS.LAST_SAVED)
  const stash = JSON.parse(storage.getItem(accountStashKey(uid)) ?? '{}') as Stored
  const live: Stored = Object.fromEntries(
    liveKeys(storage).map((key) => [key, storage.getItem(key)]),
  )
  storage.setItem(accountStashKey(owner), JSON.stringify(live))
  try {
    replaceKeys(storage, live, stash)
    storage.setItem(STORAGE_KEYS.SYNC_OWNER, uid)
  } catch (error) {
    // Fits: all of this was in storage together a moment ago.
    replaceKeys(storage, stash, live)
    storage.removeItem(accountStashKey(owner))
    throw error
  }
  storage.removeItem(accountStashKey(uid))
  return true
}

/** Removes the owner's data from this browser. The caller makes sure it is safe elsewhere. */
export function forgetOwner(storage: StorageLike): void {
  const owner = loadSyncOwner(storage)
  if (owner === null) return
  for (const key of liveKeys(storage)) storage.removeItem(key)
  storage.removeItem(STORAGE_KEYS.LAST_SAVED)
  storage.removeItem(STORAGE_KEYS.SELECTED_SEMESTER)
  storage.removeItem(STORAGE_KEYS.STUDY_TIMER)
  storage.removeItem(STORAGE_KEYS.ASSISTANT)
  storage.removeItem(syncBaseKey(owner))
  storage.removeItem(STORAGE_KEYS.SYNC_OWNER)
}
