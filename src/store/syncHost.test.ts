import { createStorageSyncHost } from './syncHost'
import { createSession } from './session'
import {
  createMemoryStorage,
  loadProfileData,
  saveProfiles,
  saveProfileData,
} from '@/services/storage/localStore'
import { claimStorage } from '@/services/storage/accounts'
import { profileKey } from '@/services/storage/keys'
import { createEmptyAppData } from '@/domain/model'
import { createSemester } from '@/domain/semester'
import type { CloudPayload } from '@/domain/merge'

const NOW = new Date('2026-07-04T12:00:00Z')

/** Storage already claimed by the account the host is for. */
function ownedStorage() {
  const storage = createMemoryStorage()
  claimStorage(storage, 'u1')
  return storage
}

describe('createStorageSyncHost', () => {
  it('refuses to work once another account owns the browser', () => {
    const storage = ownedStorage()
    const session = createSession({ storage, now: () => NOW })
    const host = createStorageSyncHost(storage, session, 'u1')
    const payload = host.getLocalPayload()
    claimStorage(storage, 'u2')
    expect(() => host.getLocalPayload()).toThrow()
    expect(() => host.applyRemotePayload(payload)).toThrow()
  })

  it('keeps the base in memory when storage is full', () => {
    const storage = ownedStorage()
    const session = createSession({ storage, now: () => NOW })
    const host = createStorageSyncHost(storage, session, 'u1')
    const payload = host.getLocalPayload()
    host.saveBase(payload)
    expect(createStorageSyncHost(storage, session, 'u1').loadBase()).toEqual(payload)
    storage.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError')
    }
    const next = { ...payload, activeProfileId: null }
    host.saveBase(next)
    expect(host.loadBase()).toEqual(next)
    expect(createStorageSyncHost(storage, session, 'u1').loadBase()).toBeNull()
  })

  it('restores a damaged profile from the cloud and keeps a copy', () => {
    const storage = ownedStorage()
    const session = createSession({ storage, now: () => NOW })
    const host = createStorageSyncHost(storage, session, 'u1')
    const payload = host.getLocalPayload()
    const id = payload.profiles[0]!.id
    storage.setItem(profileKey(id), '{oops')
    host.applyRemotePayload(payload)
    expect(loadProfileData(storage, id)).not.toBeNull()
    expect(session.unreadableCopies()).toHaveLength(1)

    storage.setItem(profileKey(id), '{"v":9}')
    host.applyRemotePayload(payload)
    expect(storage.getItem(profileKey(id))).toBe('{"v":9}')
  })

  it('getLocalPayload reads every profile from storage', () => {
    const storage = ownedStorage()
    const session = createSession({ storage, now: () => NOW })
    const activeId = session.profilesStore.getState().activeProfileId
    const host = createStorageSyncHost(storage, session, 'u1')

    const payload = host.getLocalPayload()
    expect(payload.activeProfileId).toBe(activeId)
    expect(payload.profiles).toHaveLength(1)
    expect(payload.profiles[0]!.id).toBe(activeId)
    expect(payload.profiles[0]!.data).not.toBeNull()
  })

  it('applyRemotePayload writes profiles back and refreshes the session', () => {
    const storage = ownedStorage()
    const session = createSession({ storage, now: () => NOW })
    const activeId = session.profilesStore.getState().activeProfileId
    const host = createStorageSyncHost(storage, session, 'u1')

    const remoteData = createEmptyAppData(NOW.toISOString())
    remoteData.semesters.push(createSemester('Winter 2026-2027', 'rs'))
    const payload: CloudPayload = {
      activeProfileId: activeId,
      profiles: [
        {
          id: activeId,
          name: 'Renamed Remotely',
          lastModified: NOW.toISOString(),
          data: remoteData,
        },
      ],
    }

    host.applyRemotePayload(payload)

    // Storage + session both reflect the remote change.
    expect(loadProfileData(storage, activeId)!.semesters[0]!.name).toBe('Winter 2026-2027')
    expect(session.appStore.getState().data.semesters[0]!.name).toBe('Winter 2026-2027')
    expect(session.profilesStore.getState().profiles[0]!.name).toBe('Renamed Remotely')
  })

  it('falls back to the first profile when the active id is unknown', () => {
    const storage = ownedStorage()
    saveProfiles(storage, [{ id: 'x', name: 'X' }])
    const data = createEmptyAppData(NOW.toISOString())
    data.semesters.push(createSemester('Spring 2026', 's'))
    saveProfileData(storage, 'x', data, data.lastModified)
    const session = createSession({ storage, now: () => NOW })
    const host = createStorageSyncHost(storage, session, 'u1')

    host.applyRemotePayload({
      activeProfileId: 'ghost',
      profiles: [{ id: 'x', name: 'X', lastModified: NOW.toISOString(), data }],
    })
    expect(session.profilesStore.getState().activeProfileId).toBe('x')
  })
})
