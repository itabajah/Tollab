import { STORAGE_KEYS } from './keys'
import type { StorageLike } from './localStore'

/** Whether the side menu was left small on this device. */
export function loadSideMenuSmall(storage: StorageLike): boolean {
  try {
    return storage.getItem(STORAGE_KEYS.SIDE_MENU) === 'small'
  } catch {
    return false
  }
}

/** Remembers it. Only a convenience, so a full storage is not worth an error. */
export function saveSideMenuSmall(storage: StorageLike, small: boolean): void {
  try {
    if (small) storage.setItem(STORAGE_KEYS.SIDE_MENU, 'small')
    else storage.removeItem(STORAGE_KEYS.SIDE_MENU)
  } catch {
    // It still changes until the page closes.
  }
}
