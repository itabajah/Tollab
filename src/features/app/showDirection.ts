import { directionOf, type Language } from '@/lib/i18n/languages'

/** Tells the browser the language and its direction, which the whole layout follows. */
export function showDirection(language: Language): void {
  document.documentElement.lang = language
  document.documentElement.dir = directionOf(language)
}
