import {
  createMemoryStorage,
  loadProfiles,
  saveProfiles,
  loadActiveProfileId,
  saveActiveProfileId,
  loadProfileData,
  saveProfileData,
  deleteProfileData,
  inspectProfile,
  keepUnreadableCopy,
  loadUnreadableCopies,
  ensureClientId,
} from './localStore'
import { STORAGE_KEYS, profileKey } from './keys'
import { createEmptyAppData } from '@/domain/model'

const NOW = '2026-07-04T10:00:00.000Z'

describe('profiles list', () => {
  it('returns empty list when nothing stored', () => {
    expect(loadProfiles(createMemoryStorage())).toEqual([])
  })

  it('round-trips profile metas', () => {
    const storage = createMemoryStorage()
    saveProfiles(storage, [{ id: 'a', name: 'Alpha' }])
    expect(loadProfiles(storage)).toEqual([{ id: 'a', name: 'Alpha' }])
  })

  it('ignores corrupted stored lists', () => {
    const storage = createMemoryStorage()
    storage.setItem(STORAGE_KEYS.PROFILES, '{bad')
    expect(loadProfiles(storage)).toEqual([])
  })

  it('salvages an over-long name instead of discarding the whole registry', () => {
    const storage = createMemoryStorage()
    storage.setItem(
      STORAGE_KEYS.PROFILES,
      JSON.stringify([
        { id: 'a', name: 'Alpha' },
        { id: 'b', name: 'x'.repeat(80) },
      ]),
    )
    const profiles = loadProfiles(storage)
    expect(profiles.map((p) => p.id)).toEqual(['a', 'b']) // neither lost
    expect(profiles[1]!.name.length).toBeLessThanOrEqual(50)
  })

  it('drops only entries with no usable id, keeping the rest', () => {
    const storage = createMemoryStorage()
    storage.setItem(
      STORAGE_KEYS.PROFILES,
      JSON.stringify([{ id: 'a', name: 'Alpha' }, { name: 'no id' }, 42, null]),
    )
    expect(loadProfiles(storage).map((p) => p.id)).toEqual(['a'])
  })
})

describe('inspectProfile', () => {
  it('tells missing, readable, damaged and newer data apart', () => {
    const storage = createMemoryStorage()
    const status = () => inspectProfile(storage, 'p1').status
    expect(status()).toBe('missing')
    storage.setItem(profileKey('p1'), '{"totally":"broken"}')
    expect(status()).toBe('damaged')
    storage.setItem(profileKey('p1'), '{oops')
    expect(status()).toBe('damaged')
    storage.setItem(profileKey('p1'), '{"v":4,"data":{}}')
    expect(status()).toBe('newer')
    const data = createEmptyAppData(NOW)
    storage.setItem(profileKey('p1'), JSON.stringify({ v: 3, dataVersion: 9, savedAt: NOW, data }))
    expect(status()).toBe('newer')
    saveProfileData(storage, 'p1', data, NOW)
    expect(status()).toBe('ok')
  })
})

describe('keepUnreadableCopy', () => {
  it('keeps the exact bytes once', () => {
    const storage = createMemoryStorage()
    keepUnreadableCopy(storage, 'p1') // nothing stored: nothing to keep
    expect(loadUnreadableCopies(storage)).toEqual([])
    storage.setItem(profileKey('p1'), '{oops')
    keepUnreadableCopy(storage, 'p1')
    keepUnreadableCopy(storage, 'p1')
    expect(loadUnreadableCopies(storage)).toEqual([{ profileId: 'p1', raw: '{oops' }])
  })

  it('reads a damaged list of copies as empty', () => {
    const storage = createMemoryStorage()
    storage.setItem(STORAGE_KEYS.UNREADABLE, '{bad')
    expect(loadUnreadableCopies(storage)).toEqual([])
  })
})

describe('active profile id', () => {
  it('round-trips and defaults to null', () => {
    const storage = createMemoryStorage()
    expect(loadActiveProfileId(storage)).toBeNull()
    saveActiveProfileId(storage, 'p1')
    expect(loadActiveProfileId(storage)).toBe('p1')
  })
})

describe('profile data', () => {
  it('round-trips app data per profile', () => {
    const storage = createMemoryStorage()
    const data = createEmptyAppData(NOW)
    saveProfileData(storage, 'p1', data, NOW)
    expect(loadProfileData(storage, 'p1')).toEqual(data)
    expect(loadProfileData(storage, 'other')).toBeNull()
  })

  it('deletes profile data', () => {
    const storage = createMemoryStorage()
    saveProfileData(storage, 'p1', createEmptyAppData(NOW), NOW)
    deleteProfileData(storage, 'p1')
    expect(loadProfileData(storage, 'p1')).toBeNull()
  })
})

describe('ensureClientId', () => {
  it('creates a stable client id', () => {
    const storage = createMemoryStorage()
    const id = ensureClientId(storage)
    expect(id).toBeTruthy()
    expect(ensureClientId(storage)).toBe(id)
  })
})
