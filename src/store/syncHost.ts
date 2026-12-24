import {
  addUnreadableCopy,
  deleteProfileData,
  inspectProfile,
  keepUnreadableCopy,
  loadActiveProfileId,
  loadProfiles,
  saveActiveProfileId,
  saveProfileData,
  saveProfiles,
  type StorageLike,
} from '@/services/storage/localStore'
import { isSwitching, loadSyncOwner } from '@/services/storage/accounts'
import { clearSyncBase, loadSyncBase, saveSyncBase } from '@/services/sync/syncBase'
import { SUPPORTED_DATA_VERSION } from '@/domain/model'
import { deepEqual } from '@/lib/deepEqual'
import type { CloudPayload } from '@/domain/merge'
import type { SyncHost } from '@/services/sync/backend'
import type { Session } from './session'

/**
 * Bridges the sync engine to local storage + the live session. getLocalPayload
 * reads every profile (the cloud model is one node holding all profiles);
 * applyRemotePayload writes the merged set back and refreshes the in-memory
 * stores so the UI reflects remote changes immediately.
 */
export function createStorageSyncHost(
  storage: StorageLike,
  session: Session,
  uid: string,
): SyncHost {
  // Used only when storage has no room for the base.
  let memoryBase: CloudPayload | null = null

  /** Another tab may have signed in to a different account before this one noticed. */
  const requireOwner = () => {
    if (loadSyncOwner(storage) !== uid || isSwitching(storage)) {
      throw new Error('This browser switched accounts')
    }
  }

  return {
    getLocalPayload(): CloudPayload {
      requireOwner()
      // Persist any pending debounced edit first so the payload reflects the
      // latest local state, rather than relying on the session's separate
      // debounce having already fired (an undocumented ordering coupling).
      session.flush()
      const metas = loadProfiles(storage)
      return {
        activeProfileId: loadActiveProfileId(storage),
        profiles: metas.map((meta) => {
          const stored = inspectProfile(storage, meta.id)
          if (stored.status !== 'ok') return { ...meta, lastModified: null, data: null }
          const { data, version } = stored
          const saved = { ...meta, lastModified: data.lastModified, data }
          return version < SUPPORTED_DATA_VERSION ? { ...saved, dataVersion: version } : saved
        }),
      }
    },

    applyRemotePayload(payload: CloudPayload): void {
      requireOwner()
      const metas = payload.profiles.map((p) => ({ id: p.id, name: p.name }))
      const removed = loadProfiles(storage).filter((old) => !metas.some((m) => m.id === old.id))
      // Contents first: a profile must never be listed without its data.
      for (const { id, data } of payload.profiles) {
        if (data === null) continue // unreadable here: leave the stored bytes alone
        const stored = inspectProfile(storage, id)
        if (stored.status === 'newer') continue
        if (stored.status === 'damaged') keepUnreadableCopy(storage, id)
        if (stored.status !== 'ok' || !deepEqual(stored.data, data)) {
          saveProfileData(storage, id, data, data.lastModified)
        }
      }
      if (metas.length > 0) saveProfiles(storage, metas)
      const active =
        payload.activeProfileId && metas.some((m) => m.id === payload.activeProfileId)
          ? payload.activeProfileId
          : (metas[0]?.id ?? null)
      if (active) saveActiveProfileId(storage, active)
      session.refreshFromStorage()
      if (metas.length > 0) for (const { id } of removed) deleteProfileData(storage, id)
    },

    loadBase: () => loadSyncBase(storage, uid) ?? memoryBase,

    saveBase(payload) {
      try {
        saveSyncBase(storage, uid, payload)
        memoryBase = null
      } catch {
        // No room. An outdated base would be wrong for longer than this page lives.
        clearSyncBase(storage, uid)
        memoryBase = payload
      }
    },

    keepCloudCopy: (raw) => addUnreadableCopy(storage, 'cloud', JSON.stringify(raw)),
  }
}
