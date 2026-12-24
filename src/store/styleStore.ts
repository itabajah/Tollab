import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Style } from '@/lib/styles'
import type { StorageLike } from '@/services/storage/localStore'
import { loadStyle, saveStyle } from '@/services/storage/style'

export interface StyleState {
  style: Style
  choose: (style: Style) => void
}
export type StyleStore = StoreApi<StyleState>

/** Belongs to this device rather than to the data, so it is never synced. */
export function createStyleStore(storage: StorageLike): StyleStore {
  return createStore<StyleState>((set) => ({
    style: loadStyle(storage),
    choose: (style) => {
      saveStyle(storage, style)
      set({ style })
    },
  }))
}
