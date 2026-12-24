import { z } from 'zod'
import { STORAGE_KEYS } from './keys'
import type { StorageLike } from './localStore'

/**
 * The chat stays on this device: it is neither synced nor part of a backup. What
 * can't be read is dropped, since nothing in it is the only copy of anything.
 */
const profileSchema = z.object({
  messages: z.array(z.unknown()).default([]),
  /** The day of the last daily check, YYYY-MM-DD. */
  checked: z.string().default(''),
  /** There are suggestions the student hasn't seen. */
  unread: z.boolean().default(false),
  /** Another one each time the chat is cleared, so that other tabs drop theirs too. */
  cleared: z.string().default(''),
})
const savedSchema = z.object({
  /** The student turned it on. Nothing is sent before that. */
  on: z.boolean().default(false),
  /** The version of what they agreed to, see `CONSENT`. */
  agreed: z.string().default(''),
  /** Until when the agent is to be left alone, in milliseconds. */
  restUntil: z.number().default(0),
  /** Another one each time the assistant is turned off, for the same reason. */
  turnedOff: z.string().default(''),
  profiles: z.record(z.string(), profileSchema).default({}),
})
export type SavedAssistant = z.infer<typeof savedSchema>
export type SavedChat = z.infer<typeof profileSchema>

export const emptyChat = (): SavedChat => ({
  messages: [],
  checked: '',
  unread: false,
  cleared: '',
})

export function loadAssistant(storage: StorageLike): SavedAssistant {
  try {
    return savedSchema.parse(JSON.parse(storage.getItem(STORAGE_KEYS.ASSISTANT) ?? '{}'))
  } catch {
    return savedSchema.parse({})
  }
}

/** Only a convenience, so a full storage is not worth an error. */
export function saveAssistant(storage: StorageLike, saved: SavedAssistant): void {
  try {
    storage.setItem(STORAGE_KEYS.ASSISTANT, JSON.stringify(saved))
  } catch {
    // The chat still works until the page closes.
  }
}
