import { createStore, type StoreApi } from 'zustand/vanilla'
import type { StorageLike } from '@/services/storage/localStore'
import { loadSideMenuSmall, saveSideMenuSmall } from '@/services/storage/sideMenu'

export interface SideMenuState {
  /** Shrunk to a strip of icons; null until chosen, which leaves it to the style. */
  small: boolean | null
  setSmall: (small: boolean) => void
}
export type SideMenuStore = StoreApi<SideMenuState>

/** Belongs to this screen rather than to the data, so it is never synced. */
export function createSideMenuStore(storage: StorageLike): SideMenuStore {
  return createStore<SideMenuState>((set) => ({
    small: loadSideMenuSmall(storage),
    setSmall: (small) => {
      saveSideMenuSmall(storage, small)
      set({ small })
    },
  }))
}
