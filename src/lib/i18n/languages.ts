/** The languages of the interface. What users typed or imported stays in its own. */
export const LANGUAGES = [
  { code: 'en', name: 'English', dir: 'ltr' },
  { code: 'he', name: 'עברית', dir: 'rtl' },
  { code: 'ar', name: 'العربية', dir: 'rtl' },
] as const

export type Language = (typeof LANGUAGES)[number]['code']

/** `iw` is what old browsers call Hebrew. */
const ALIASES: Readonly<Record<string, Language>> = { iw: 'he' }

export const isLanguage = (code: unknown): code is Language =>
  LANGUAGES.some((language) => language.code === code)

/** The first language of the browser's list that Tollab has, such as 'he' for 'he-IL'. */
export function languageFor(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const code = tag.toLowerCase().split('-')[0]!
    const language = ALIASES[code] ?? code
    if (isLanguage(language)) return language
  }
  return 'en'
}

export const directionOf = (language: Language): 'ltr' | 'rtl' =>
  LANGUAGES.find(({ code }) => code === language)!.dir
