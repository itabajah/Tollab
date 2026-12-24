import { createStore, type StoreApi } from 'zustand/vanilla'
import { loadMessages, setMessages } from '@/lib/i18n'
import type { Language } from '@/lib/i18n/languages'
import { saveLanguage } from '@/services/storage/language'
import type { StorageLike } from '@/services/storage/localStore'

export interface LanguageState {
  /** The language on screen. */
  language: Language
  /** Shows the language this device opens in. Without a connection it stays English for now. */
  open: () => Promise<void>
  /** Switches and remembers it. False when its texts could not be loaded. */
  choose: (language: Language) => Promise<boolean>
}
export type LanguageStore = StoreApi<LanguageState>

/** Belongs to this device rather than to the data, so it is never synced. */
export function createLanguageStore(storage: StorageLike, opening: Language): LanguageStore {
  // The last one asked for wins, also when an earlier one takes longer to load.
  let wanted: Language = 'en'

  return createStore<LanguageState>((set) => {
    const show = async (language: Language): Promise<boolean> => {
      wanted = language
      try {
        const messages = await loadMessages(language)
        if (wanted !== language) return true
        setMessages(messages)
        set({ language })
        return true
      } catch {
        return false
      }
    }
    return {
      language: 'en',
      open: async () => {
        await show(opening)
      },
      choose: async (language) => {
        const shown = await show(language)
        if (shown && wanted === language) saveLanguage(storage, language)
        return shown
      },
    }
  })
}
