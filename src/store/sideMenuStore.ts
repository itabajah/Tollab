import { createStore, type StoreApi } from 'zustand/vanilla'
import type { StorageLike } from '@/services/storage/localStore'
import { loadSideMenuSmall, saveSideMenuSmall } from '@/services/storage/sideMenu'

export interface SideMenuState {
  /** Shrunk to a strip of icons. */
  small: boolean
  toggle: () => void
}
export type SideMenuStore = StoreApi<SideMenuState>

/** Belongs to this screen rather than to the data, so it is never synced. */
export function createSideMenuStore(storage: StorageLike): SideMenuStore {
  return createStore<SideMenuState>((set, get) => ({
    small: loadSideMenuSmall(storage),
    toggle: () => {
      const small = !get().small
      saveSideMenuSmall(storage, small)
      set({ small })
    },
  }))
}
