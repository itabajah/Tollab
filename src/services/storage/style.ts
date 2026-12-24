import { isStyle, STYLES, type Style } from '@/lib/styles'
import { STORAGE_KEYS } from './keys'
import type { StorageLike } from './localStore'

/** The style picked on this device. */
export function loadStyle(storage: StorageLike): Style {
  try {
    const saved = storage.getItem(STORAGE_KEYS.STYLE)
    return isStyle(saved) ? saved : STYLES[0]
  } catch {
    return STYLES[0]
  }
}

/** Remembers it. A full storage is not worth an error: it still changes until the page closes. */
export function saveStyle(storage: StorageLike, style: Style): void {
  try {
    storage.setItem(STORAGE_KEYS.STYLE, style)
  } catch {
    // Picked again next time.
  }
}
