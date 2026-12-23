import { UnreadableDataError } from '@/store/session'

/**
 * Bridge for surfacing a local-save failure from outside React (the session's
 * `onSaveError`, wired in the composition root) into the in-app toast. A plain
 * DOM event keeps the session decoupled from React; {@link SaveErrorWatcher}
 * listens for it.
 */
export const SAVE_ERROR_EVENT = 'tollab:save-error'

export type SaveErrorKind = 'save' | 'damaged' | 'newer'

// The session reads storage before React mounts, so a failure can come first.
let unseen: SaveErrorKind | null = null

/** Fire when a local write fails so the UI can warn the user. No-op without a DOM. */
export function notifySaveError(error?: unknown): void {
  if (typeof window === 'undefined') return
  unseen = error instanceof UnreadableDataError ? error.reason : 'save'
  window.dispatchEvent(new Event(SAVE_ERROR_EVENT))
}

/** Returns the latest failure not shown yet, once. */
export function takeSaveError(): SaveErrorKind | null {
  const kind = unseen
  unseen = null
  return kind
}
