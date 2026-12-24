import { accountStashKey, profileKey, STORAGE_KEYS, syncBaseKey } from './keys'
import {
  addUnreadableCopy,
  loadProfiles,
  loadUnreadableCopies,
  saveProfiles,
  type StorageLike,
} from './localStore'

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
 * Whether the live data is being exchanged for another account's. Another tab sees
 * the changes one by one, and in between it must neither read nor write any of them.
 * An owner's data is only in the stash from the first of these changes to the last.
 */
export function isSwitching(storage: StorageLike): boolean {
  const owner = loadSyncOwner(storage)
  return owner !== null && storage.getItem(accountStashKey(owner)) !== null
}

const parseStash = (raw: string | null) => JSON.parse(raw ?? '{}') as Stored

/**
 * Exchanges everything live, whatever is left of it, for what `uid` has in the stash.
 * The list of profiles goes first and comes back last: none is ever listed without its data.
 */
function bringBack(storage: StorageLike, uid: string, others: Stored): void {
  const list = STORAGE_KEYS.PROFILES
  const { [list]: profiles, ...stash } = parseStash(storage.getItem(accountStashKey(uid)))
  for (const key of new Set([list, ...liveKeys(storage), ...Object.keys(others)])) {
    storage.removeItem(key)
  }
  for (const [key, raw] of Object.entries(stash)) if (raw !== null) storage.setItem(key, raw)
  if (typeof profiles === 'string') storage.setItem(list, profiles)
  storage.setItem(STORAGE_KEYS.SYNC_OWNER, uid)
}

/** Completes a switch that was cut off, by a crash for example. */
export function finishSwitch(storage: StorageLike): void {
  const owner = loadSyncOwner(storage)
  if (owner === null || !isSwitching(storage)) return
  bringBack(storage, owner, {})
  storage.removeItem(accountStashKey(owner))
}

/**
 * Data without an owner (saved before the first sign-in, or after an account's data
 * was removed) becomes that of `uid`, beside what `uid` still has in the stash.
 */
function adopt(storage: StorageLike, uid: string): boolean {
  const raw = storage.getItem(accountStashKey(uid))
  if (raw === null) {
    storage.setItem(STORAGE_KEYS.SYNC_OWNER, uid)
    return false
  }
  const live: Stored = Object.fromEntries(
    liveKeys(storage).map((key) => [key, storage.getItem(key)]),
  )
  const here = loadProfiles(storage)
  const copies = loadUnreadableCopies(storage)
  try {
    bringBack(storage, uid, {})
    const back = loadProfiles(storage)
    const added = here.filter((p) => !back.some(({ id }) => id === p.id))
    for (const { id } of added) {
      const data = live[profileKey(id)]
      if (typeof data === 'string') storage.setItem(profileKey(id), data)
    }
    if (added.length > 0) saveProfiles(storage, [...back, ...added])
    for (const copy of copies) addUnreadableCopy(storage, copy.profileId, copy.raw)
  } catch (error) {
    storage.removeItem(STORAGE_KEYS.SYNC_OWNER)
    for (const key of [...liveKeys(storage), ...Object.keys(parseStash(raw))]) {
      storage.removeItem(key)
    }
    for (const [key, value] of Object.entries(live)) {
      if (value !== null) storage.setItem(key, value)
    }
    throw error
  }
  storage.removeItem(accountStashKey(uid))
  return true
}

/**
 * Makes `uid` the owner of the live data. Returns true when the live data was
 * swapped and must be read again. Throws, with everything back as it was, when
 * storage has no room: half a swap would leave one account's data under the
 * other's name.
 */
export function claimStorage(storage: StorageLike, uid: string): boolean {
  const owner = loadSyncOwner(storage)
  if (owner === null) return adopt(storage, uid)
  if (owner === uid) {
    if (!isSwitching(storage)) return false
    finishSwitch(storage) // another tab is about to finish it in the same way
    return true
  }

  // Another person may be signing in: the chat is not theirs, and neither is the choice to use it.
  storage.removeItem(STORAGE_KEYS.ASSISTANT)
  // Only for this account's profiles. Its last cloud copy covers it when it returns.
  storage.removeItem(STORAGE_KEYS.LAST_SAVED)
  // When another tab began this switch, the live data is no longer whole, but the stash is.
  if (!isSwitching(storage)) {
    const live = Object.fromEntries(liveKeys(storage).map((key) => [key, storage.getItem(key)]))
    storage.setItem(accountStashKey(owner), JSON.stringify(live))
  }
  const live = parseStash(storage.getItem(accountStashKey(owner)))
  const stash = storage.getItem(accountStashKey(uid))
  try {
    if (stash === null) storage.setItem(accountStashKey(uid), '{}')
    bringBack(storage, uid, live)
  } catch (error) {
    // Fits: all of this was in storage together a moment ago.
    if (stash === null) storage.removeItem(accountStashKey(uid))
    bringBack(storage, owner, parseStash(stash))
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
