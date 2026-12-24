import {
  clampText,
  createEmptyAppData,
  VALIDATION_LIMITS,
  type AppData,
  type ProfileMeta,
} from '@/domain/model'
import { newId } from '@/domain/ids'
import { DEFAULT_PROFILE_NAME } from '@/domain/merge'
import { mergeAppData, sameContent } from '@/domain/merge3'
import { deepEqual } from '@/lib/deepEqual'
import { t } from '@/lib/i18n'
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
import { finishSwitch, isSwitching, loadSyncOwner } from '@/services/storage/accounts'
import { profileKey, STORAGE_KEYS } from '@/services/storage/keys'
import { openingLanguage } from '@/services/storage/language'
import { createLanguageStore, type LanguageStore } from './languageStore'
import { createStyleStore, type StyleStore } from './styleStore'
import { createSideMenuStore, type SideMenuStore } from './sideMenuStore'
import { createStudyTimerStore, type StudyTimerStore } from './studyTimerStore'
import { loadSelectedSemester, saveSelectedSemester } from '@/services/storage/selectedSemester'
import { clearSyncBase } from '@/services/sync/syncBase'
import {
  buildBackupFile,
  buildExportFile,
  type BackupFile,
  type ExportFileV3,
  type SavedProfile,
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
  /** The browser's languages, best first. A first visit opens in one of them. */
  deviceLanguages?: readonly string[]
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

export interface RestoredProfile {
  id: string
  name: string
  active: boolean
  status: 'restored' | 'alreadyHere'
}

/** Nothing was entered in it yet. */
const isUnused = ({ semesters, gradeGoal }: AppData) =>
  semesters.length === 0 && deepEqual(gradeGoal, createEmptyAppData('').gradeGoal)

export interface Session {
  appStore: AppStore
  profilesStore: ProfilesStore
  createProfile: (name: string) => Result
  renameProfile: (id: string, name: string) => Result
  deleteProfile: (id: string) => void
  switchProfile: (id: string) => void
  /**
   * Changes a profile's data whether or not it is still the active one, for work
   * that takes a while. Returns false when the profile no longer exists.
   */
  updateProfile: (id: string, change: (data: AppData) => AppData) => boolean
  /**
   * Brings saved profiles back next to the ones that are here, and opens the one
   * that was open. Nothing with content is overwritten, and a profile that is
   * here unchanged is not added again. Null when they could not all be saved, in
   * which case none of them is.
   */
  restoreProfiles: (saved: SavedProfile[]) => RestoredProfile[] | null
  buildExport: () => ExportFileV3
  /** All profiles, and the names of those whose stored data can't be read. */
  buildBackup: () => { file: BackupFile; unreadable: string[] }
  /**
   * Runs an edit and returns a function that takes it back. Undo reverts only
   * what this edit changed: anything edited or synced since then stays. It
   * returns false when there is nothing left to take back.
   */
  undoable: (edit: () => void) => () => boolean
  /** The study session being timed on this device. */
  studyTimer: StudyTimerStore
  /** The language of the interface on this device. */
  language: LanguageStore
  /** Whether the side menu is shrunk on this device. */
  sideMenu: SideMenuStore
  /** The style the interface is drawn in on this device. */
  style: StyleStore
  /** Safety copies of saved data that could not be read, for the user to download. */
  unreadableCopies: () => UnreadableCopy[]
  /** Picks up what another tab of the same browser saved, keeping this tab's own edits. */
  syncFromOtherTab: () => void
  /** Starts over from storage after its contents were swapped for another account's. */
  reopen: () => void
  /** Silently re-reads profiles, active id and active data from storage (post-sync). */
  refreshFromStorage: () => void
  /** Saves pending edits now. False when some could not be saved. */
  flush: () => boolean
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

  // Before the first profile is created, which is how a first visit is told apart.
  const language = createLanguageStore(
    storage,
    openingLanguage(storage, options.deviceLanguages ?? []),
  )

  // --- bootstrap ------------------------------------------------------------
  /** Without its base, the next sync restores from the cloud instead of deleting there. */
  const forgetSyncBase = () => {
    const owner = loadSyncOwner(storage)
    if (owner !== null) clearSyncBase(storage, owner)
  }

  /** Reads the profile list and the active id, creating a first profile when there is none. */
  const openRegistry = (): { profiles: ProfileMeta[]; activeId: string } => {
    let profiles = loadProfiles(storage)
    let activeId = loadActiveProfileId(storage)
    if (profiles.length === 0) {
      forgetSyncBase()
      // An older version could lose the list while the data was still there.
      const orphaned = activeId !== null && inspectProfile(storage, activeId).status !== 'missing'
      const id = orphaned ? activeId! : newId()
      profiles = [{ id, name: DEFAULT_PROFILE_NAME }]
      persist(() => {
        // Contents before the list: another tab must not find a profile without them.
        const empty = createEmptyAppData(now().toISOString())
        if (!orphaned) saveProfileData(storage, id, empty, empty.lastModified)
        saveProfiles(storage, profiles)
      })
    }
    // Their contents are gone. As empty profiles older than anything, they take in
    // whatever the cloud still has, and count as saved when it has nothing either.
    const lost = profiles.filter((p) => inspectProfile(storage, p.id).status === 'missing')
    if (lost.length > 0) {
      forgetSyncBase()
      const empty = createEmptyAppData(new Date(0).toISOString())
      persist(() => {
        for (const { id } of lost) saveProfileData(storage, id, empty, empty.lastModified)
      })
    }
    if (activeId === null || !profiles.some((p) => p.id === activeId)) {
      activeId = profiles[0]!.id
      persist(() => saveActiveProfileId(storage, activeId!))
    }
    return { profiles, activeId }
  }
  persist(() => finishSwitch(storage))
  const { profiles, activeId } = openRegistry()

  // Saving is refused while the active profile holds bytes that must survive.
  let saveBlock: UnreadableDataError | null = null
  // The stored bytes this tab last read or wrote, and their contents. Different
  // bytes at save time mean another tab saved in between.
  let seenRaw: string | null = null
  let seenData: AppData | null = null
  /** The account that was signed in then. */
  let seenOwner: string | null = null
  const markSeen = (id: string, data: AppData) => {
    seenRaw = storage.getItem(profileKey(id))
    seenData = data
    seenOwner = loadSyncOwner(storage)
  }

  /**
   * Reads a profile that is about to become active. Unreadable data opens as
   * empty, so its bytes are either copied aside first (damaged) or protected
   * from every later save (newer build, or no room for the copy). Missing data
   * opens as empty too, but nothing is saved: it may be on its way from another tab.
   */
  const openProfile = (id: string): AppData => {
    saveBlock = null
    const stored = inspectProfile(storage, id)
    if (stored.status === 'ok') {
      markSeen(id, stored.data)
      return stored.data
    }
    const empty = createEmptyAppData(now().toISOString())
    markSeen(id, empty)
    // The profile opens empty, which must not look like the user emptied it.
    forgetSyncBase()
    if (stored.status === 'missing') return empty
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
    // Another tab is putting this account's data away. It is dropped or saved once that is done.
    if (!dirty || isSwitching(storage)) return
    const owner = loadSyncOwner(storage)
    if (owner !== null && seenOwner !== null && owner !== seenOwner) {
      dirty = false // the profile on screen went away with its account
      return
    }
    if (saveBlock !== null) {
      onSaveError?.(saveBlock)
      return
    }
    const id = profilesStore.getState().activeProfileId
    const registry = loadProfiles(storage)
    if (registry.length > 0 && !registry.some((p) => p.id === id)) {
      dirty = false // another tab deleted this profile; don't bring it back
      return
    }
    const ok = persist(() => {
      const data = mergeWithOtherTab(id, appStore.getState().data)
      if (registry.length === 0) saveProfiles(storage, profilesStore.getState().profiles)
      saveProfileData(storage, id, data, data.lastModified)
      markSeen(id, data)
      if (data !== appStore.getState().data) setDataSilently(data)
      return true
    })
    // Clear the dirty flag only on a successful write — a failed save (e.g. quota)
    // must stay dirty so the next flush/debounce retries it rather than dropping it.
    dirty = ok !== true
  }

  /** Combines unsaved edits with whatever another tab stored since this tab last looked. */
  const mergeWithOtherTab = (id: string, data: AppData): AppData => {
    if (storage.getItem(profileKey(id)) === seenRaw) return data
    const stored = inspectProfile(storage, id)
    if (stored.status === 'ok') return mergeAppData(seenData, data, stored.data, now())
    if (stored.status === 'newer') throw new UnreadableDataError('newer')
    if (stored.status === 'damaged') keepUnreadableCopy(storage, id)
    return data
  }

  /** Opens the semester that was open last in this profile, if it still exists. */
  const restoreSelection = (id: string) => {
    const selected = loadSelectedSemester(storage, id)
    const state = appStore.getState()
    if (state.data.semesters.some((semester) => semester.id === selected)) {
      state.selectSemester(selected)
    }
  }
  restoreSelection(activeId)

  const unsubscribe = appStore.subscribe((state, prev) => {
    if (state.currentSemesterId !== prev.currentSemesterId && !applyingExternal) {
      saveSelectedSemester(
        storage,
        profilesStore.getState().activeProfileId,
        state.currentSemesterId,
      )
    }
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
    restoreSelection(id)
  }

  /** Another tab may have added or removed profiles since this one loaded the list. */
  const reloadRegistry = () => {
    const stored = loadProfiles(storage)
    if (stored.length > 0 && !deepEqual(stored, profilesStore.getState().profiles)) {
      profilesStore.getState().setProfiles(stored)
    }
    return stored
  }

  // --- profile operations ---------------------------------------------------
  const validateProfileName = (name: string, excludeId?: string): string | null => {
    const trimmed = name.trim()
    if (trimmed.length === 0) return t.profile.nameRequired
    if (trimmed.length > VALIDATION_LIMITS.PROFILE_NAME_MAX) return t.profile.nameTooLong
    const taken = profilesStore
      .getState()
      .profiles.some((p) => p.id !== excludeId && p.name.toLowerCase() === trimmed.toLowerCase())
    if (taken) return t.profile.nameTaken
    return null
  }

  const uniqueProfileName = (base: string, others: ProfileMeta[]): string => {
    const names = new Set(others.map((p) => p.name.toLowerCase()))
    if (!names.has(base.toLowerCase())) return base
    for (let n = 2; ; n++) {
      const suffix = ` (${n})`
      const candidate = clampText(base, VALIDATION_LIMITS.PROFILE_NAME_MAX - suffix.length) + suffix
      if (!names.has(candidate.toLowerCase())) return candidate
    }
  }

  const addProfile = (name: string, data: AppData): ProfileMeta => {
    writePending()
    const meta: ProfileMeta = { id: newId(), name }
    const nextProfiles = [...profilesStore.getState().profiles, meta]
    profilesStore.getState().setProfiles(nextProfiles)
    persist(() => saveProfileData(storage, meta.id, data, data.lastModified))
    persist(() => saveProfiles(storage, nextProfiles))
    saveBlock = null
    markSeen(meta.id, data)
    activateProfile(meta.id, data)
    onDirty?.() // profile registry changed — let the sync engine push it
    return meta
  }

  const session: Session = {
    appStore,
    profilesStore,

    createProfile(name) {
      reloadRegistry()
      const error = validateProfileName(name)
      if (error !== null) return { ok: false, error }
      addProfile(name.trim(), createEmptyAppData(now().toISOString()))
      return { ok: true }
    },

    renameProfile(id, name) {
      reloadRegistry()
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
      reloadRegistry()
      const remaining = profilesStore.getState().profiles.filter((p) => p.id !== id)
      // Out of the list before its contents go, or another tab would find it empty.
      persist(() => {
        if (remaining.length > 0) saveProfiles(storage, remaining)
        else storage.removeItem(STORAGE_KEYS.PROFILES)
        deleteProfileData(storage, id)
      })
      saveSelectedSemester(storage, id, null)

      if (remaining.length === 0) {
        const meta: ProfileMeta = { id: newId(), name: DEFAULT_PROFILE_NAME }
        const empty = createEmptyAppData(now().toISOString())
        profilesStore.getState().setProfiles([meta])
        persist(() => {
          saveProfileData(storage, meta.id, empty, empty.lastModified)
          saveProfiles(storage, [meta])
        })
        saveBlock = null
        markSeen(meta.id, empty)
        activateProfile(meta.id, empty)
        onDirty?.() // deletion must propagate (else another device re-broadcasts it)
        return
      }

      profilesStore.getState().setProfiles(remaining)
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

    updateProfile(id, change) {
      if (id === profilesStore.getState().activeProfileId) {
        const data = appStore.getState().data
        const next = change(data)
        if (next === data) return true
        appStore.getState().setData(next)
        appStore.getState().touch()
        return true
      }
      reloadRegistry()
      const stored = inspectProfile(storage, id)
      if (stored.status !== 'ok' || !profilesStore.getState().profiles.some((p) => p.id === id)) {
        return false
      }
      const next = change(stored.data)
      if (next === stored.data) return true
      const lastModified = now().toISOString()
      const saved = persist(() => {
        saveProfileData(storage, id, { ...next, lastModified }, lastModified)
        return true
      })
      onDirty?.()
      return saved === true
    },

    restoreProfiles(saved) {
      writePending()
      // Edits that could not be saved exist only on screen, which is about to change.
      if (dirty && saveBlock === null) return null
      reloadRegistry()
      const { profiles: metas, activeProfileId } = profilesStore.getState()
      const here = metas.flatMap((meta) => {
        const stored = inspectProfile(storage, meta.id)
        return stored.status === 'ok' ? [{ ...meta, data: stored.data }] : []
      })
      const take = (match: (p: (typeof here)[number]) => boolean) => {
        const at = here.findIndex(match)
        return at === -1 ? undefined : here.splice(at, 1)[0]
      }

      const next = [...metas]
      const writes: Array<{ id: string; data: AppData }> = []
      const results = saved.map(({ name: savedName, active, data }): RestoredProfile => {
        const base =
          clampText(savedName.trim(), VALIDATION_LIMITS.PROFILE_NAME_MAX).trim() || 'Imported'
        const sameName = (p: ProfileMeta) => p.name.toLowerCase() === base.toLowerCase()
        const same = take(
          (p) => sameContent(p.data, data) && (sameName(p) || data.semesters.length > 0),
        )
        if (same) return { id: same.id, name: same.name, active, status: 'alreadyHere' }

        // A browser starts with an empty profile, which the restored one replaces.
        const empty = take((p) => sameName(p) && isUnused(p.data))
        if (empty) {
          writes.push({ id: empty.id, data: { ...data, lastModified: now().toISOString() } })
          return { id: empty.id, name: empty.name, active, status: 'restored' }
        }
        const meta: ProfileMeta = {
          id: newId(),
          name: uniqueProfileName(base, next),
        }
        next.push(meta)
        writes.push({ id: meta.id, data })
        return { id: meta.id, name: meta.name, active, status: 'restored' }
      })

      const before = writes.map(
        ({ id }) => [profileKey(id), storage.getItem(profileKey(id))] as const,
      )
      const written = persist(() => {
        try {
          for (const { id, data } of writes) saveProfileData(storage, id, data, data.lastModified)
          saveProfiles(storage, next)
        } catch (error) {
          // The new ones first, which makes room for the old contents.
          for (const [key, raw] of before) if (raw === null) storage.removeItem(key)
          for (const [key, raw] of before) if (raw !== null) storage.setItem(key, raw)
          throw error
        }
        return true
      })
      if (!written) return null

      profilesStore.getState().setProfiles(next)
      const open = results.find((r) => r.active) ?? results[0]
      const openId = open?.id ?? activeProfileId
      activateProfile(openId, openProfile(openId))
      onDirty?.()
      return results
    },

    language,
    sideMenu: createSideMenuStore(storage),
    style: createStyleStore(storage),
    studyTimer: createStudyTimerStore(storage, () => now().getTime()),

    undoable(edit) {
      const profileId = profilesStore.getState().activeProfileId
      const { data: before, currentSemesterId } = appStore.getState()
      edit()
      const { data: after } = appStore.getState()
      let done = after === before

      return () => {
        if (done || profilesStore.getState().activeProfileId !== profileId) return false
        done = true
        // The state after the edit is the common ancestor: going back to `before`
        // is one change to it, and everything that happened since is the other.
        const { data } = appStore.getState()
        const restored = mergeAppData(after, data, before, now())
        if (sameContent(restored, data)) return false
        appStore.getState().setData({ ...restored, lastModified: now().toISOString() })
        const reselect =
          currentSemesterId !== null &&
          !after.semesters.some((s) => s.id === currentSemesterId) &&
          restored.semesters.some((s) => s.id === currentSemesterId)
        if (reselect) appStore.getState().selectSemester(currentSemesterId)
        return true
      }
    },

    buildExport() {
      const { profiles: metas, activeProfileId } = profilesStore.getState()
      const meta = metas.find((p) => p.id === activeProfileId)
      return buildExportFile(meta?.name ?? 'Profile', appStore.getState().data, now().toISOString())
    },

    buildBackup() {
      writePending()
      const { profiles: metas, activeProfileId } = profilesStore.getState()
      const unreadable: string[] = []
      const saved = metas.flatMap(({ id, name }): SavedProfile[] => {
        const active = id === activeProfileId
        // The open profile's newest edits may not fit in storage, but do fit in a file.
        if (active && saveBlock === null) return [{ name, active, data: appStore.getState().data }]
        const stored = inspectProfile(storage, id)
        if (stored.status === 'ok') return [{ name, active, data: stored.data }]
        unreadable.push(name)
        return []
      })
      return { file: buildBackupFile(saved, now().toISOString()), unreadable }
    },

    unreadableCopies: () => loadUnreadableCopies(storage),

    syncFromOtherTab() {
      if (isSwitching(storage)) return // the last change of the switch calls this again
      writePending()
      const stored = reloadRegistry()
      if (stored.length === 0) return // storage was cleared: this tab still has the data
      seenOwner = loadSyncOwner(storage)
      const active = profilesStore.getState().activeProfileId
      if (!stored.some((p) => p.id === active)) {
        const next = loadActiveProfileId(storage)
        const id = stored.find((p) => p.id === next)?.id ?? stored[0]!.id
        activateProfile(id, openProfile(id))
      } else if (!dirty && storage.getItem(profileKey(active)) !== seenRaw) {
        const { mended } = inspectProfile(storage, active)
        setDataSilently(openProfile(active))
        if (mended) onDirty?.() // the older app may have sent its version to the cloud
      }
    },

    reopen() {
      const next = openRegistry()
      profilesStore.getState().setProfiles(next.profiles)
      activateProfile(next.activeId, openProfile(next.activeId))
    },

    refreshFromStorage() {
      const previousActive = profilesStore.getState().activeProfileId
      const nextProfiles = loadProfiles(storage)
      if (nextProfiles.length > 0) profilesStore.getState().setProfiles(nextProfiles)

      const storedActive = loadActiveProfileId(storage)
      const nextActive =
        storedActive !== null && nextProfiles.some((p) => p.id === storedActive)
          ? storedActive
          : profilesStore.getState().activeProfileId
      profilesStore.getState().setActiveProfileId(nextActive)

      // An edit that couldn't be saved (e.g. storage is full) exists only here.
      const unsaved =
        dirty && nextActive === previousActive
          ? { base: seenData, data: appStore.getState().data }
          : null
      const stored = openProfile(nextActive)
      setDataSilently(unsaved ? mergeAppData(unsaved.base, unsaved.data, stored, now()) : stored)
    },

    flush() {
      writePending()
      return !dirty
    },

    dispose() {
      unsubscribe()
      if (pendingTimer !== null) clearTimeout(pendingTimer)
    },
  }

  return session
}
