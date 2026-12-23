import {
  createEmptyAppData,
  VALIDATION_LIMITS,
  type AppData,
  type ProfileMeta,
} from '@/domain/model'
import { newId } from '@/domain/ids'
import {
  loadActiveProfileId,
  loadProfileData,
  loadProfiles,
  saveActiveProfileId,
  saveProfileData,
  saveProfiles,
  deleteProfileData,
  inspectProfile,
  keepUnreadableCopy,
  loadUnreadableCopies,
  type UnreadableCopy,
  type StorageLike,
} from '@/services/storage/localStore'
import {
  buildExportFile,
  type ExportFileV3,
  type ParsedImport,
} from '@/services/storage/exportImport'
import { createAppStore, type AppStore } from './appStore'
import { createProfilesStore, type ProfilesStore } from './profilesStore'

/**
 * The session controller owns the lifetime of the stores and all profile
 * orchestration. Ordering rule that keeps data safe: pending writes are always
 * flushed for the OLD active profile before the active profile changes.
 */
export interface SessionOptions {
  storage: StorageLike
  now?: () => Date
  saveDebounceMs?: number
  /** Fired synchronously on every local data change (the sync engine listens). */
  onDirty?: () => void
  onSaveError?: (error: unknown) => void
}

/** Saved data that this build can't read. `reason` decides what the user can do about it. */
export class UnreadableDataError extends Error {
  constructor(readonly reason: 'damaged' | 'newer') {
    super(
      reason === 'newer'
        ? 'The saved data was written by a newer version of Tollab.'
        : 'The saved data could not be read. A copy was kept.',
    )
    this.name = 'UnreadableDataError'
  }
}

export type Result = { ok: true } | { ok: false; error: string }

export interface Session {
  appStore: AppStore
  profilesStore: ProfilesStore
  createProfile: (name: string) => Result
  renameProfile: (id: string, name: string) => Result
  deleteProfile: (id: string) => void
  switchProfile: (id: string) => void
  importProfile: (parsed: ParsedImport) => { profileId: string; name: string }
  buildExport: () => ExportFileV3
  /** Safety copies of saved data that could not be read, for the user to download. */
  unreadableCopies: () => UnreadableCopy[]
  /** Silently re-reads profiles, active id and active data from storage (post-sync). */
  refreshFromStorage: () => void
  flush: () => void
  dispose: () => void
}

export function createSession(options: SessionOptions): Session {
  const { storage, onDirty, onSaveError } = options
  const now = options.now ?? (() => new Date())
  const saveDebounceMs = options.saveDebounceMs ?? 250

  const persist = <T>(write: () => T): T | undefined => {
    try {
      return write()
    } catch (error) {
      onSaveError?.(error)
      return undefined
    }
  }

  // --- bootstrap ------------------------------------------------------------
  let profiles = loadProfiles(storage)
  if (profiles.length === 0) {
    const meta: ProfileMeta = { id: newId(), name: 'Default Profile' }
    profiles = [meta]
    const empty = createEmptyAppData(now().toISOString())
    persist(() => {
      saveProfiles(storage, profiles)
      saveProfileData(storage, meta.id, empty, empty.lastModified)
      saveActiveProfileId(storage, meta.id)
    })
  }

  let activeId = loadActiveProfileId(storage)
  if (activeId === null || !profiles.some((p) => p.id === activeId)) {
    activeId = profiles[0]!.id
    persist(() => saveActiveProfileId(storage, activeId!))
  }

  // Saving is refused while the active profile holds bytes that must survive.
  let saveBlock: UnreadableDataError | null = null

  /**
   * Reads a profile that is about to become active. Unreadable data opens as
   * empty, so its bytes are either copied aside first (damaged) or protected
   * from every later save (newer build, or no room for the copy).
   */
  const openProfile = (id: string): AppData => {
    saveBlock = null
    const stored = inspectProfile(storage, id)
    if (stored.status === 'ok') return stored.data
    const empty = createEmptyAppData(now().toISOString())
    if (stored.status === 'missing') {
      persist(() => saveProfileData(storage, id, empty, empty.lastModified))
      return empty
    }
    const error = new UnreadableDataError(stored.status)
    const copied =
      stored.status === 'damaged' &&
      persist(() => {
        keepUnreadableCopy(storage, id)
        return true
      })
    if (!copied) saveBlock = error
    onSaveError?.(error)
    return empty
  }

  const initialData = openProfile(activeId)

  const appStore = createAppStore(initialData, { now })
  const profilesStore = createProfilesStore({ profiles, activeProfileId: activeId })

  // --- persistence ----------------------------------------------------------
  let pendingTimer: ReturnType<typeof setTimeout> | null = null
  let dirty = false
  let applyingExternal = false

  const writePending = () => {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer)
      pendingTimer = null
    }
    if (!dirty) return
    if (saveBlock !== null) {
      onSaveError?.(saveBlock)
      return
    }
    const { data } = appStore.getState()
    const id = profilesStore.getState().activeProfileId
    const ok = persist(() => {
      saveProfileData(storage, id, data, data.lastModified)
      return true
    })
    // Clear the dirty flag only on a successful write — a failed save (e.g. quota)
    // must stay dirty so the next flush/debounce retries it rather than dropping it.
    dirty = ok !== true
  }

  const unsubscribe = appStore.subscribe((state, prev) => {
    if (state.data === prev.data || applyingExternal) return
    dirty = true
    onDirty?.()
    if (pendingTimer !== null) clearTimeout(pendingTimer)
    pendingTimer = setTimeout(writePending, saveDebounceMs)
  })

  const setDataSilently = (data: AppData) => {
    applyingExternal = true
    try {
      appStore.getState().setData(data)
    } finally {
      applyingExternal = false
    }
  }

  const activateProfile = (id: string, data: AppData) => {
    dirty = false // whatever is still unsaved belongs to the previous profile
    profilesStore.getState().setActiveProfileId(id)
    persist(() => saveActiveProfileId(storage, id))
    setDataSilently(data)
  }

  // --- profile operations ---------------------------------------------------
  const validateProfileName = (name: string, excludeId?: string): string | null => {
    const trimmed = name.trim()
    if (trimmed.length === 0) return 'Profile name is required'
    if (trimmed.length > VALIDATION_LIMITS.PROFILE_NAME_MAX) return 'Profile name is too long'
    const taken = profilesStore
      .getState()
      .profiles.some((p) => p.id !== excludeId && p.name.toLowerCase() === trimmed.toLowerCase())
    if (taken) return 'A profile with this name already exists'
    return null
  }

  const uniqueProfileName = (base: string): string => {
    const names = new Set(profilesStore.getState().profiles.map((p) => p.name.toLowerCase()))
    if (!names.has(base.toLowerCase())) return base
    for (let n = 2; ; n++) {
      const candidate = `${base} (${n})`
      if (!names.has(candidate.toLowerCase())) return candidate
    }
  }

  const addProfile = (name: string, data: AppData): ProfileMeta => {
    writePending()
    const meta: ProfileMeta = { id: newId(), name }
    const nextProfiles = [...profilesStore.getState().profiles, meta]
    profilesStore.getState().setProfiles(nextProfiles)
    persist(() => {
      saveProfiles(storage, nextProfiles)
      saveProfileData(storage, meta.id, data, data.lastModified)
    })
    saveBlock = null
    activateProfile(meta.id, data)
    onDirty?.() // profile registry changed — let the sync engine push it
    return meta
  }

  const session: Session = {
    appStore,
    profilesStore,

    createProfile(name) {
      const error = validateProfileName(name)
      if (error !== null) return { ok: false, error }
      addProfile(name.trim(), createEmptyAppData(now().toISOString()))
      return { ok: true }
    },

    renameProfile(id, name) {
      const error = validateProfileName(name, id)
      if (error !== null) return { ok: false, error }
      const nextProfiles = profilesStore
        .getState()
        .profiles.map((p) => (p.id === id ? { ...p, name: name.trim() } : p))
      profilesStore.getState().setProfiles(nextProfiles)
      persist(() => saveProfiles(storage, nextProfiles))

      // Bump the profile's data timestamp so the rename wins cloud merges.
      if (id === profilesStore.getState().activeProfileId) {
        appStore.getState().touch()
        writePending()
      } else {
        const data = loadProfileData(storage, id)
        if (data !== null) {
          data.lastModified = now().toISOString()
          persist(() => saveProfileData(storage, id, data, data.lastModified))
        }
      }
      onDirty?.() // rename must propagate to the cloud
      return { ok: true }
    },

    deleteProfile(id) {
      writePending()
      const remaining = profilesStore.getState().profiles.filter((p) => p.id !== id)
      persist(() => deleteProfileData(storage, id))

      if (remaining.length === 0) {
        const meta: ProfileMeta = { id: newId(), name: 'Default Profile' }
        const empty = createEmptyAppData(now().toISOString())
        profilesStore.getState().setProfiles([meta])
        persist(() => {
          saveProfiles(storage, [meta])
          saveProfileData(storage, meta.id, empty, empty.lastModified)
        })
        saveBlock = null
        activateProfile(meta.id, empty)
        onDirty?.() // deletion must propagate (else another device re-broadcasts it)
        return
      }

      profilesStore.getState().setProfiles(remaining)
      persist(() => saveProfiles(storage, remaining))
      if (profilesStore.getState().activeProfileId === id) {
        const next = remaining[0]!
        activateProfile(next.id, openProfile(next.id))
      }
      onDirty?.() // deletion must propagate (else another device re-broadcasts it)
    },

    switchProfile(id) {
      if (!profilesStore.getState().profiles.some((p) => p.id === id)) return
      if (profilesStore.getState().activeProfileId === id) return
      writePending()
      activateProfile(id, openProfile(id))
      onDirty?.() // active-profile change is part of the synced payload
    },

    importProfile(parsed) {
      // Clamp to the schema limit — an over-long name (common in legacy/hand-edited
      // export files) would otherwise be rejected on the next load and orphan the
      // whole profile registry.
      const base = (parsed.profileName?.trim() || 'Imported').slice(
        0,
        VALIDATION_LIMITS.PROFILE_NAME_MAX,
      )
      const name = uniqueProfileName(base)
      const meta = addProfile(name, parsed.data)
      return { profileId: meta.id, name: meta.name }
    },

    buildExport() {
      const { profiles: metas, activeProfileId } = profilesStore.getState()
      const meta = metas.find((p) => p.id === activeProfileId)
      return buildExportFile(meta?.name ?? 'Profile', appStore.getState().data, now().toISOString())
    },

    unreadableCopies: () => loadUnreadableCopies(storage),

    refreshFromStorage() {
      const nextProfiles = loadProfiles(storage)
      if (nextProfiles.length > 0) profilesStore.getState().setProfiles(nextProfiles)

      const storedActive = loadActiveProfileId(storage)
      const nextActive =
        storedActive !== null && nextProfiles.some((p) => p.id === storedActive)
          ? storedActive
          : profilesStore.getState().activeProfileId
      profilesStore.getState().setActiveProfileId(nextActive)

      setDataSilently(openProfile(nextActive))
    },

    flush: writePending,

    dispose() {
      unsubscribe()
      if (pendingTimer !== null) clearTimeout(pendingTimer)
    },
  }

  return session
}
