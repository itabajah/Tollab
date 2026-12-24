import { en, type Messages } from './en'
import type { Language } from './languages'

/**
 * Every text of the interface, in the language on screen: `t.common.save`.
 * English is always here; the others load when they are chosen. Read `t` where
 * the text is needed, not into a constant, which would keep the old language.
 */
export let t: Messages = en

/** Switches `t`. What is already drawn has to be drawn again, see `Providers`. */
export function setMessages(messages: Messages): void {
  t = messages
}

export async function loadMessages(language: Language): Promise<Messages> {
  switch (language) {
    case 'en':
      return en
    case 'he':
      return (await import('./he')).he
    case 'ar':
      return (await import('./ar')).ar
  }
}

export type { Messages }
