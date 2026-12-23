import { isLanguage, languageFor, type Language } from '@/lib/i18n/languages'
import { STORAGE_KEYS } from './keys'
import type { StorageLike } from './localStore'

/**
 * The language to open in. A first visit follows the browser and remembers it.
 * Whoever used Tollab before it had languages keeps English until they choose,
 * so this has to run before the first profile is created.
 */
export function openingLanguage(storage: StorageLike, preferred: readonly string[]): Language {
  try {
    const saved = storage.getItem(STORAGE_KEYS.LANGUAGE)
    if (isLanguage(saved)) return saved
    const usedBefore =
      storage.getItem(STORAGE_KEYS.PROFILES) !== null ||
      storage.getItem(STORAGE_KEYS.ACTIVE) !== null
    const language = usedBefore ? 'en' : languageFor(preferred)
    saveLanguage(storage, language)
    return language
  } catch {
    return languageFor(preferred)
  }
}

/** Remembers it. A full storage is not worth an error: it still changes until the page closes. */
export function saveLanguage(storage: StorageLike, language: Language): void {
  try {
    storage.setItem(STORAGE_KEYS.LANGUAGE, language)
  } catch {
    // Asked again next time.
  }
}
