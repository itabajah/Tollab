import { createSession, type Session } from './session'
import {
  createMemoryStorage,
  loadProfileData,
  saveProfiles,
  saveProfileData,
  saveActiveProfileId,
  type StorageLike,
} from '@/services/storage/localStore'
import { STORAGE_KEYS, profileKey } from '@/services/storage/keys'
import { appDataSchema, createEmptyAppData, courseSchema, type AppData } from '@/domain/model'
import { parseImportFile, type SavedProfile } from '@/services/storage/exportImport'
import { createSemester } from '@/domain/semester'

const T1 = new Date('2026-07-04T12:00:00.000Z')

function makeSession(
  storage: StorageLike = createMemoryStorage(),
  extra: Partial<Parameters<typeof createSession>[0]> = {},
): Session {
  return createSession({ storage, now: () => T1, saveDebounceMs: 250, ...extra })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('bootstrap', () => {
  it('creates a Default Profile on a fresh install', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const { profiles, activeProfileId } = session.profilesStore.getState()
    expect(profiles).toHaveLength(1)
    expect(profiles[0]!.name).toBe('Default Profile')
    expect(activeProfileId).toBe(profiles[0]!.id)
    expect(session.appStore.getState().data.semesters).toEqual([])
    // persisted immediately so a reload finds it
    expect(loadProfileData(storage, activeProfileId)).not.toBeNull()
  })

  it('recovers when the active profile id points nowhere', () => {
    const storage = createMemoryStorage()
    const first = makeSession(storage)
    const goodId = first.profilesStore.getState().activeProfileId
    first.dispose()
    storage.setItem(STORAGE_KEYS.ACTIVE, 'ghost')
    const session = makeSession(storage)
    expect(session.profilesStore.getState().activeProfileId).toBe(goodId)
  })

  it('finds the data again after an older version lost the profile list', () => {
    const storage = createMemoryStorage()
    const first = makeSession(storage)
    first.appStore.getState().addSemester('Spring 2026')
    first.flush()
    saveProfiles(storage, [])
    expect(makeSession(storage).appStore.getState().data.semesters).toHaveLength(1)
  })

  it('preserves unreadable active-profile bytes instead of overwriting them with empty', () => {
    const storage = createMemoryStorage()
    const id = 'p1'
    saveProfiles(storage, [{ id, name: 'Mine' }])
    saveActiveProfileId(storage, id)
    const corruptBytes = '{"v":3,"savedAt":"x","data":{"semesters":"not-an-array"}}'
    storage.setItem(profileKey(id), corruptBytes)

    const onSaveError = vi.fn()
    const session = makeSession(storage, { onSaveError })

    expect(session.appStore.getState().data.semesters).toEqual([]) // shows empty in memory
    expect(storage.getItem(profileKey(id))).toBe(corruptBytes) // but did NOT overwrite
    expect(onSaveError).toHaveBeenCalled()
  })

  it('clamps an over-long imported profile name so the registry survives a reload', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    session.restoreProfiles([
      { name: 'y'.repeat(80), active: true, data: createEmptyAppData(T1.toISOString()) },
    ])
    session.dispose()

    const reloaded = makeSession(storage)
    expect(reloaded.profilesStore.getState().profiles.length).toBeGreaterThanOrEqual(2)
  })
})

describe('two tabs on the same storage', () => {
  const twoTabs = () => {
    const storage = createMemoryStorage()
    const first = makeSession(storage)
    first.appStore.getState().addSemester('Spring 2026')
    first.appStore
      .getState()
      .addCourse(courseSchema.parse({ id: 'c1', name: 'Algo', color: 'hsl(0, 45%, 50%)' }))
    first.flush()
    return { storage, first, second: makeSession(storage) }
  }
  const titles = (s: Session) =>
    s.appStore.getState().data.semesters[0]!.courses[0]!.homework.map((h) => h.title)

  it('keeps edits made in both tabs, even if a tab never heard about the other', () => {
    const { storage, first, second } = twoTabs()
    first.appStore.getState().addHomework('c1', 'From tab 1', '')
    first.flush()
    second.appStore.getState().addHomework('c1', 'From tab 2', '')
    second.flush()
    expect(titles(second).sort()).toEqual(['From tab 1', 'From tab 2'])
    expect(titles(makeSession(storage)).sort()).toEqual(['From tab 1', 'From tab 2'])
  })

  it('shows the other tab’s changes and keeps an unsaved edit', () => {
    vi.useFakeTimers()
    const { first, second } = twoTabs()
    const onDirty = vi.fn()
    second.appStore.getState().addHomework('c1', 'Unsaved', '')
    first.appStore.getState().addHomework('c1', 'Saved', '')
    first.flush()
    second.syncFromOtherTab()
    first.syncFromOtherTab()
    expect(titles(second).sort()).toEqual(['Saved', 'Unsaved'])
    expect(titles(first).sort()).toEqual(['Saved', 'Unsaved'])
    expect(onDirty).not.toHaveBeenCalled()
  })

  it('stays on its own profile when the other tab switches or adds one', () => {
    const { first, second } = twoTabs()
    const active = second.profilesStore.getState().activeProfileId
    first.createProfile('Work')
    second.syncFromOtherTab()
    expect(second.profilesStore.getState().activeProfileId).toBe(active)
    second.createProfile('Third')
    const names = second.profilesStore.getState().profiles.map((p) => p.name)
    expect(names).toEqual(['Default Profile', 'Work', 'Third'])
  })

  it('does not bring back a profile the other tab deleted', () => {
    vi.useFakeTimers()
    const { storage, first, second } = twoTabs()
    const doomed = second.profilesStore.getState().activeProfileId
    first.createProfile('Work')
    second.appStore.getState().addHomework('c1', 'Too late', '')
    first.deleteProfile(doomed)
    second.syncFromOtherTab()
    expect(second.profilesStore.getState().profiles.map((p) => p.name)).toEqual(['Work'])
    expect(second.appStore.getState().data.semesters).toEqual([])
    expect(storage.getItem(profileKey(doomed))).toBeNull()
  })

  it('does not write over data a newer version saved in the other tab', () => {
    const { storage, second } = twoTabs()
    const id = second.profilesStore.getState().activeProfileId
    storage.setItem(profileKey(id), '{"v":3,"dataVersion":99}')
    second.appStore.getState().addHomework('c1', 'X', '')
    second.flush()
    expect(storage.getItem(profileKey(id))).toBe('{"v":3,"dataVersion":99}')
  })

  it('writes everything back after storage was cleared elsewhere', () => {
    const { storage, second } = twoTabs()
    const id = second.profilesStore.getState().activeProfileId
    storage.removeItem(STORAGE_KEYS.PROFILES)
    storage.removeItem(profileKey(id))
    second.syncFromOtherTab()
    second.appStore.getState().addHomework('c1', 'Still here', '')
    second.flush()
    expect(titles(makeSession(storage))).toEqual(['Still here'])
  })
})

describe('unreadable saved data', () => {
  const setupWith = (raw: string) => {
    const storage = createMemoryStorage()
    saveProfiles(storage, [{ id: 'p1', name: 'Mine' }])
    saveActiveProfileId(storage, 'p1')
    storage.setItem(profileKey('p1'), raw)
    const onSaveError = vi.fn()
    return { storage, onSaveError, session: makeSession(storage, { onSaveError }) }
  }

  it('keeps a copy of damaged data before an edit overwrites it', () => {
    const { storage, session } = setupWith('{"v":3,"broken":true}')
    session.appStore.getState().addSemester('Spring 2026')
    session.flush()
    expect(loadProfileData(storage, 'p1')!.semesters).toHaveLength(1)
    expect(session.unreadableCopies()).toEqual([{ profileId: 'p1', raw: '{"v":3,"broken":true}' }])
  })

  it('never overwrites data saved by a newer version', () => {
    const raw = '{"v":3,"dataVersion":99,"data":{}}'
    const { storage, session, onSaveError } = setupWith(raw)
    session.appStore.getState().addSemester('Spring 2026')
    session.flush()
    expect(storage.getItem(profileKey('p1'))).toBe(raw)
    expect(onSaveError).toHaveBeenLastCalledWith(expect.objectContaining({ reason: 'newer' }))

    // Other profiles keep working.
    session.createProfile('Second')
    session.appStore.getState().addSemester('Spring 2026')
    session.flush()
    const second = session.profilesStore.getState().activeProfileId
    expect(loadProfileData(storage, second)!.semesters).toHaveLength(1)
  })

  it('leaves damaged data alone when there is no room for a copy', () => {
    const storage = createMemoryStorage()
    saveProfiles(storage, [{ id: 'p1', name: 'Mine' }])
    saveActiveProfileId(storage, 'p1')
    storage.setItem(profileKey('p1'), '{oops')
    const realSet = storage.setItem.bind(storage)
    storage.setItem = (key, value) => {
      if (key === STORAGE_KEYS.UNREADABLE) throw new DOMException('quota', 'QuotaExceededError')
      realSet(key, value)
    }
    const session = makeSession(storage)
    session.appStore.getState().addSemester('Spring 2026')
    session.flush()
    expect(storage.getItem(profileKey('p1'))).toBe('{oops')
  })

  it('protects damaged data when switching to its profile', () => {
    const { storage, session } = setupWith('{oops')
    session.createProfile('Second')
    storage.setItem(profileKey('p1'), '{other')
    session.switchProfile('p1')
    session.appStore.getState().addSemester('Spring 2026')
    session.flush()
    expect(session.unreadableCopies().map((c) => c.raw)).toContain('{other')
  })
})

describe('saved data can always be read back', () => {
  it('survives a cleared title and over-long fields', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const s = session.appStore.getState()
    s.addSemester('Spring 2026')
    s.addCourse(courseSchema.parse({ id: 'c1', name: 'Algo', color: 'hsl(0, 45%, 50%)' }))
    const long = 'x'.repeat(6000)
    const hw = s.addHomework('c1', 'Wet 1', '')!
    s.updateHomework('c1', hw, { title: '' })
    s.updateHomework('c1', hw, { notes: long })
    s.addHomework('c1', long, '')
    s.addHomeworkLink('c1', hw, long)
    s.addRecording('c1', 'lectures', long)
    s.addRecordingTab('c1', long)
    s.updateCourse('c1', (c) => {
      Object.assign(c, { lecturer: long, notes: long, number: long, points: long })
    })
    session.flush()
    session.dispose()

    const course = makeSession(storage).appStore.getState().data.semesters[0]!.courses[0]!
    expect(course.homework).toHaveLength(2)
    expect(course.homework[0]!.title).toBe('Wet 1')
    expect(course.homework[0]!.notes).toHaveLength(5000)
    expect(course.recordings.tabs).toHaveLength(3)
    expect(course.lecturer).toHaveLength(200)
  })

  it('ignores settings a reload could not read', () => {
    const session = makeSession()
    const s = session.appStore.getState()
    const semester = s.addSemester('Spring 2026')
    s.updateSettings({ baseColorHue: 999 })
    s.updateCalendarSettings(semester, { startHour: 99 })
    const { data } = session.appStore.getState()
    expect(data.settings.baseColorHue).toBe(200)
    expect(data.semesters[0]!.calendarSettings.startHour).toBe(8)
  })
})

describe('debounced persistence', () => {
  it('saves data changes after the debounce window and stamps lastModified', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const id = session.profilesStore.getState().activeProfileId

    session.appStore.getState().addSemester('Spring 2026')
    // not yet written
    expect(loadProfileData(storage, id)!.semesters).toEqual([])
    vi.advanceTimersByTime(250)
    const stored = loadProfileData(storage, id)!
    expect(stored.semesters[0]!.name).toBe('Spring 2026')
    expect(stored.lastModified).toBe(T1.toISOString())
  })

  it('coalesces rapid changes into one write burst', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    const setSpy = vi.fn(storage.setItem.bind(storage))
    const spied: StorageLike = { ...storage, setItem: setSpy }
    const session = createSession({ storage: spied, now: () => T1, saveDebounceMs: 250 })
    setSpy.mockClear()

    session.appStore.getState().addSemester('A 2026')
    session.appStore.getState().addSemester('B 2026')
    session.appStore.getState().addSemester('C 2026')
    vi.advanceTimersByTime(250)
    const id = session.profilesStore.getState().activeProfileId
    expect(setSpy.mock.calls.filter(([key]) => key === profileKey(id))).toHaveLength(1)
  })

  it('notifies onDirty immediately on every local change', () => {
    vi.useFakeTimers()
    const onDirty = vi.fn()
    const session = makeSession(createMemoryStorage(), { onDirty })
    session.appStore.getState().addSemester('Spring 2026')
    expect(onDirty).toHaveBeenCalledTimes(1)
  })

  it('surfaces storage failures through onSaveError', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    const onSaveError = vi.fn()
    const session = createSession({ storage, now: () => T1, saveDebounceMs: 250, onSaveError })
    storage.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError')
    }
    session.appStore.getState().addSemester('Spring 2026')
    vi.advanceTimersByTime(250)
    expect(onSaveError).toHaveBeenCalledTimes(1)
  })

  it('flush() writes pending changes immediately', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const id = session.profilesStore.getState().activeProfileId
    session.appStore.getState().addSemester('Spring 2026')
    session.flush()
    expect(loadProfileData(storage, id)!.semesters).toHaveLength(1)
  })

  it('retries a failed save on the next flush instead of dropping the change', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    const onSaveError = vi.fn()
    const session = createSession({ storage, now: () => T1, saveDebounceMs: 250, onSaveError })
    const id = session.profilesStore.getState().activeProfileId

    let failWrites = true
    const realSet = storage.setItem.bind(storage)
    storage.setItem = (k, v) => {
      if (failWrites && k === profileKey(id)) {
        throw new DOMException('quota', 'QuotaExceededError')
      }
      realSet(k, v)
    }

    session.appStore.getState().addSemester('Spring 2026')
    vi.advanceTimersByTime(250)
    expect(onSaveError).toHaveBeenCalledTimes(1)
    expect(loadProfileData(storage, id)!.semesters).toEqual([]) // write failed

    failWrites = false
    session.flush() // still dirty → retried
    expect(loadProfileData(storage, id)!.semesters).toHaveLength(1)
  })

  it('persists per-course sort prefs across a reload (the legacy defect this rebuild fixes)', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    session.appStore.getState().addSemester('Spring 2026')
    session.appStore
      .getState()
      .addCourse(courseSchema.parse({ id: 'c1', name: 'Algo', color: 'hsl(0, 45%, 50%)' }))
    session.appStore.getState().setHomeworkSort('c1', 'name_asc')
    session.appStore.getState().setRecordingSort('c1', 'lectures', 'watched_first')
    session.appStore.getState().setShowCompletedHomework('c1', false)
    session.flush()
    session.dispose()

    // Reload from the same storage — the prefs must survive (lost in the legacy app).
    const reloaded = makeSession(storage)
    const course = reloaded.appStore.getState().data.semesters[0]!.courses[0]!
    expect(course.homeworkSort).toBe('name_asc')
    expect(course.recordingsSort.lectures).toBe('watched_first')
    expect(course.showCompletedHomework).toBe(false)
  })
})

describe('profile ops notify sync', () => {
  it('fires onDirty for create / rename / switch / delete', () => {
    const onDirty = vi.fn()
    const session = makeSession(createMemoryStorage(), { onDirty })
    const aId = session.profilesStore.getState().activeProfileId
    onDirty.mockClear() // ignore bootstrap

    session.createProfile('B')
    const bId = session.profilesStore.getState().activeProfileId
    session.renameProfile(bId, 'B renamed')
    session.switchProfile(aId)
    session.deleteProfile(bId)

    expect(onDirty.mock.calls.length).toBeGreaterThanOrEqual(4)
  })
})

describe('profile lifecycle', () => {
  it('creates, switches to, and persists a new profile', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const result = session.createProfile('Uni Stuff')
    expect(result.ok).toBe(true)
    const { profiles, activeProfileId } = session.profilesStore.getState()
    expect(profiles).toHaveLength(2)
    expect(profiles[1]!.name).toBe('Uni Stuff')
    expect(activeProfileId).toBe(profiles[1]!.id)
    expect(session.appStore.getState().data.semesters).toEqual([])
    expect(loadProfileData(storage, activeProfileId)).not.toBeNull()
  })

  it('rejects duplicate profile names case-insensitively', () => {
    const session = makeSession()
    session.createProfile('Uni')
    const dup = session.createProfile('uni')
    expect(dup.ok).toBe(false)
  })

  it('rejects empty and over-long names', () => {
    const session = makeSession()
    expect(session.createProfile('').ok).toBe(false)
    expect(session.createProfile('x'.repeat(51)).ok).toBe(false)
  })

  it('flushes pending data of the old profile before switching', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const firstId = session.profilesStore.getState().activeProfileId

    session.appStore.getState().addSemester('Spring 2026') // pending debounce
    session.createProfile('Second') // switches immediately

    const firstData = loadProfileData(storage, firstId)!
    expect(firstData.semesters).toHaveLength(1) // was flushed, not lost
    const secondId = session.profilesStore.getState().activeProfileId
    expect(loadProfileData(storage, secondId)!.semesters).toEqual([])
  })

  it('switchProfile loads the target data', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const firstId = session.profilesStore.getState().activeProfileId
    session.appStore.getState().addSemester('Spring 2026')
    session.createProfile('Second')

    session.switchProfile(firstId)
    expect(session.profilesStore.getState().activeProfileId).toBe(firstId)
    expect(session.appStore.getState().data.semesters).toHaveLength(1)
  })

  it('renames a profile and bumps its data lastModified so the rename wins merges', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const id = session.profilesStore.getState().activeProfileId
    const result = session.renameProfile(id, 'Renamed')
    expect(result.ok).toBe(true)
    expect(session.profilesStore.getState().profiles[0]!.name).toBe('Renamed')
    expect(loadProfileData(storage, id)!.lastModified).toBe(T1.toISOString())
  })

  it('deletes a profile and switches to the remaining one', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const firstId = session.profilesStore.getState().activeProfileId
    session.createProfile('Second')
    const secondId = session.profilesStore.getState().activeProfileId

    session.deleteProfile(secondId)
    expect(session.profilesStore.getState().profiles.map((p) => p.id)).toEqual([firstId])
    expect(session.profilesStore.getState().activeProfileId).toBe(firstId)
    expect(loadProfileData(storage, secondId)).toBeNull()
  })

  it('recreates a Default Profile when the last profile is deleted', () => {
    const session = makeSession()
    const onlyId = session.profilesStore.getState().activeProfileId
    session.deleteProfile(onlyId)
    const { profiles, activeProfileId } = session.profilesStore.getState()
    expect(profiles).toHaveLength(1)
    expect(profiles[0]!.name).toBe('Default Profile')
    expect(profiles[0]!.id).not.toBe(onlyId)
    expect(activeProfileId).toBe(profiles[0]!.id)
  })
})

describe('the selected semester', () => {
  const selected = (session: Session) => {
    const { data, currentSemesterId } = session.appStore.getState()
    return data.semesters.find((s) => s.id === currentSemesterId)?.name
  }
  /** A session where Spring is open although Winter is newer. */
  const withSpringOpen = (storage: StorageLike) => {
    const session = makeSession(storage)
    const spring = session.appStore.getState().addSemester('Spring 2026')
    session.appStore.getState().addSemester('Winter 2026-2027')
    session.appStore.getState().selectSemester(spring)
    session.flush()
    return session
  }

  it('is still open after a reload', () => {
    const storage = createMemoryStorage()
    withSpringOpen(storage)
    expect(selected(makeSession(storage))).toBe('Spring 2026')
  })

  it('is remembered for each profile', () => {
    const storage = createMemoryStorage()
    const session = withSpringOpen(storage)
    const firstId = session.profilesStore.getState().activeProfileId
    session.createProfile('Second')
    session.appStore.getState().addSemester('Summer 2025')
    session.switchProfile(firstId)
    expect(selected(session)).toBe('Spring 2026')
  })

  it('falls back to the newest when it was deleted, or the note is damaged', () => {
    const storage = createMemoryStorage()
    const session = withSpringOpen(storage)
    session.appStore.getState().deleteSemester(session.appStore.getState().currentSemesterId!)
    session.flush()
    expect(selected(makeSession(storage))).toBe('Winter 2026-2027')

    storage.setItem(STORAGE_KEYS.SELECTED_SEMESTER, '{broken')
    expect(selected(makeSession(storage))).toBe('Winter 2026-2027')
  })

  it('is not an edit, and a full storage does not get in its way', () => {
    const onDirty = vi.fn()
    const onSaveError = vi.fn()
    const storage = createMemoryStorage()
    withSpringOpen(storage)
    const full: StorageLike = {
      getItem: (key) => storage.getItem(key),
      removeItem: (key) => storage.removeItem(key),
      setItem: () => {
        throw new Error('full')
      },
    }
    const session = makeSession(full, { onDirty, onSaveError })
    session.appStore.getState().selectSemester(session.appStore.getState().data.semesters[1]!.id)
    expect(selected(session)).toBe('Winter 2026-2027')
    expect(onDirty).not.toHaveBeenCalled()
    expect(onSaveError).not.toHaveBeenCalled()
  })
})

describe('updateProfile', () => {
  const withSemester = (data: AppData): AppData => ({
    ...data,
    semesters: [...data.semesters, createSemester('Spring 2026', 's1')],
  })

  it('changes the active profile like any other edit', () => {
    const onDirty = vi.fn()
    const storage = createMemoryStorage()
    const session = makeSession(storage, { onDirty })
    const id = session.profilesStore.getState().activeProfileId

    expect(session.updateProfile(id, withSemester)).toBe(true)
    session.flush()
    expect(loadProfileData(storage, id)!.semesters).toHaveLength(1)
    expect(onDirty).toHaveBeenCalled()
  })

  it('writes to a profile that is no longer the active one', () => {
    const onDirty = vi.fn()
    const storage = createMemoryStorage()
    const session = makeSession(storage, { onDirty })
    const firstId = session.profilesStore.getState().activeProfileId
    session.createProfile('Second')
    onDirty.mockClear()

    expect(session.updateProfile(firstId, withSemester)).toBe(true)
    expect(session.appStore.getState().data.semesters).toEqual([])
    expect(onDirty).toHaveBeenCalledTimes(1)
    session.switchProfile(firstId)
    expect(session.appStore.getState().data.semesters).toHaveLength(1)
  })

  it('reports a profile that is gone and leaves the others alone', () => {
    const session = makeSession()
    session.createProfile('Second')
    const secondId = session.profilesStore.getState().activeProfileId
    session.deleteProfile(secondId)

    expect(session.updateProfile(secondId, withSemester)).toBe(false)
    expect(session.appStore.getState().data.semesters).toEqual([])
  })

  it('does nothing when the change returns the same data', () => {
    const onDirty = vi.fn()
    const session = makeSession(createMemoryStorage(), { onDirty })
    const firstId = session.profilesStore.getState().activeProfileId
    expect(session.updateProfile(firstId, (data) => data)).toBe(true)
    session.createProfile('Second')
    onDirty.mockClear()
    expect(session.updateProfile(firstId, (data) => data)).toBe(true)
    expect(onDirty).not.toHaveBeenCalled()
  })
})

describe('refreshFromStorage', () => {
  it('reloads profiles, active id and active data written externally (e.g. by sync)', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const firstId = session.profilesStore.getState().activeProfileId

    // Simulate the sync engine writing a new profile + switching active externally.
    const extraId = 'remote-profile'
    const remoteData = createEmptyAppData(T1.toISOString())
    remoteData.semesters.push(createSemester('Winter 2026-2027', 'remote-sem'))
    saveProfiles(storage, [
      { id: firstId, name: 'Default Profile' },
      { id: extraId, name: 'From Another Device' },
    ])
    saveProfileData(storage, extraId, remoteData, remoteData.lastModified)
    saveActiveProfileId(storage, extraId)

    session.refreshFromStorage()

    expect(session.profilesStore.getState().profiles.map((p) => p.name)).toContain(
      'From Another Device',
    )
    expect(session.profilesStore.getState().activeProfileId).toBe(extraId)
    expect(session.appStore.getState().data.semesters[0]!.name).toBe('Winter 2026-2027')
  })

  it('does not trigger a dirty save when refreshing', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    const onDirty = vi.fn()
    const session = makeSession(storage, { onDirty })
    session.refreshFromStorage()
    expect(onDirty).not.toHaveBeenCalled()
  })
})

describe('import / export', () => {
  const saved = (name: string, semester = name, active = false): SavedProfile => ({
    name,
    active,
    data: appDataSchema.parse({
      semesters: [{ id: 's', name: semester }],
      lastModified: T1.toISOString(),
    }),
  })
  const names = (session: Session) => session.profilesStore.getState().profiles.map((p) => p.name)
  const openSemester = (session: Session) =>
    session.appStore.getState().data.semesters.map((s) => s.name)

  it('restores next to a profile of the same name, and opens it', () => {
    const session = makeSession()
    session.createProfile('Main')
    session.appStore.getState().addSemester('Mine')
    const restored = session.restoreProfiles([saved('Main', 'Saved', true)])
    expect(restored).toMatchObject([{ name: 'Main (2)', status: 'restored' }])
    expect(names(session)).toEqual(['Default Profile', 'Main', 'Main (2)'])
    expect(openSemester(session)).toEqual(['Saved'])
  })

  it('names a profile from a file without a name', () => {
    expect(makeSession().restoreProfiles([saved('', 'Saved')])).toMatchObject([
      { name: 'Imported' },
    ])
  })

  it('brings a backup of everything back in a new browser', () => {
    const first = makeSession()
    first.appStore.getState().addSemester('One')
    first.createProfile('Second')
    first.appStore.getState().addSemester('Two')
    first.createProfile('Third')
    first.switchProfile(first.profilesStore.getState().profiles[1]!.id)
    const { file, unreadable } = first.buildBackup()
    expect(unreadable).toEqual([])

    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const { profiles } = parseImportFile(JSON.parse(JSON.stringify(file)))
    session.restoreProfiles(profiles)
    // The empty profile a browser starts with became the restored one.
    expect(names(session)).toEqual(['Default Profile', 'Second', 'Third'])
    expect(openSemester(session)).toEqual(['Two'])
    session.dispose()

    const reloaded = makeSession(storage)
    expect(openSemester(reloaded)).toEqual(['Two'])
    reloaded.switchProfile(reloaded.profilesStore.getState().profiles[0]!.id)
    expect(openSemester(reloaded)).toEqual(['One'])
  })

  it('does not add what is already here', () => {
    const session = makeSession()
    session.appStore.getState().addSemester('One')
    session.createProfile('Empty')
    const { file } = session.buildBackup()
    const restored = session.restoreProfiles(file.profiles)
    expect(restored?.map((r) => r.status)).toEqual(['alreadyHere', 'alreadyHere'])
    expect(names(session)).toEqual(['Default Profile', 'Empty'])
  })

  it('keeps two saved profiles that hold the same', () => {
    const session = makeSession()
    session.restoreProfiles([saved('A', 'Same'), saved('B', 'Same')])
    expect(names(session)).toEqual(['Default Profile', 'A', 'B'])
  })

  it('restores nothing when there is no room for everything', () => {
    const storage = createMemoryStorage()
    let room = Infinity
    const full: StorageLike = {
      ...storage,
      setItem(key, value) {
        if (room-- <= 0) throw new Error('full')
        storage.setItem(key, value)
      },
    }
    const onSaveError = vi.fn()
    const session = makeSession(full, { onSaveError })
    const keys = () => ['A', 'B'].filter((name) => names(session).includes(name))
    room = 1
    expect(session.restoreProfiles([saved('A'), saved('B')])).toBeNull()
    expect(onSaveError).toHaveBeenCalled()
    expect(keys()).toEqual([])
    room = Infinity
    expect(session.restoreProfiles([saved('A'), saved('B')])).toHaveLength(2)
  })

  it('says which profiles a backup leaves out', () => {
    const storage = createMemoryStorage()
    const session = makeSession(storage)
    const { id } = session.profilesStore.getState().profiles[0]!
    session.createProfile('Fine')
    storage.setItem(profileKey(id), '{"v":3,"dataVersion":99}')
    const { file, unreadable } = session.buildBackup()
    expect(unreadable).toEqual(['Default Profile'])
    expect(file.profiles.map((p) => p.name)).toEqual(['Fine'])
  })

  it('builds an export file for the active profile', () => {
    const session = makeSession()
    session.appStore.getState().addSemester('Spring 2026')
    const file = session.buildExport()
    expect(file.format).toBe('tollab')
    expect(file.profile.name).toBe('Default Profile')
    expect(file.data.semesters).toHaveLength(1)
  })
})
