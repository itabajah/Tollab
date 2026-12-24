import { STORAGE_KEYS } from './keys'
import type { StorageLike } from './localStore'

/** Whether the side menu was left small on this device; null when that was never chosen. */
export function loadSideMenuSmall(storage: StorageLike): boolean | null {
  try {
    const saved = storage.getItem(STORAGE_KEYS.SIDE_MENU)
    return saved === null ? null : saved === 'small'
  } catch {
    return null
  }
}

/** Remembers it. Only a convenience, so a full storage is not worth an error. */
export function saveSideMenuSmall(storage: StorageLike, small: boolean): void {
  try {
    storage.setItem(STORAGE_KEYS.SIDE_MENU, small ? 'small' : 'wide')
  } catch {
    // It still changes until the page closes.
  }
}
