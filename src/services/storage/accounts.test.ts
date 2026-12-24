import { claimStorage, finishSwitch, forgetOwner, isSwitching, loadSyncOwner } from './accounts'
import { accountStashKey, profileKey, STORAGE_KEYS } from './keys'
import { createMemoryStorage, loadProfiles, saveProfiles } from './localStore'

function withProfile(id: string) {
  const storage = createMemoryStorage()
  saveProfiles(storage, [{ id, name: id }])
  storage.setItem(profileKey(id), `data of ${id}`)
  return storage
}

describe('claimStorage', () => {
  it('gives data without an owner to the first account', () => {
    const storage = withProfile('p')
    expect(claimStorage(storage, 'A')).toBe(false)
    expect(claimStorage(storage, 'A')).toBe(false)
    expect(loadSyncOwner(storage)).toBe('A')
    expect(loadProfiles(storage)).toHaveLength(1)
  })

  it('puts one account’s data away for another, and brings it back untouched', () => {
    const storage = withProfile('p')
    claimStorage(storage, 'A')
    expect(claimStorage(storage, 'B')).toBe(true)
    expect(loadProfiles(storage)).toEqual([])
    expect(storage.getItem(profileKey('p'))).toBeNull()

    saveProfiles(storage, [{ id: 'q', name: 'q' }])
    expect(claimStorage(storage, 'A')).toBe(true)
    expect(loadProfiles(storage).map((p) => p.id)).toEqual(['p'])
    expect(storage.getItem(profileKey('p'))).toBe('data of p')
    expect(storage.getItem(accountStashKey('A'))).toBeNull()
  })

  it('changes nothing when there is no room', () => {
    const storage = withProfile('p')
    claimStorage(storage, 'A')
    const realSet = storage.setItem.bind(storage)
    storage.setItem = (key, value) => {
      if (key === accountStashKey('A')) throw new DOMException('quota', 'QuotaExceededError')
      realSet(key, value)
    }
    expect(() => claimStorage(storage, 'B')).toThrow()
    expect(storage.getItem(STORAGE_KEYS.SYNC_OWNER)).toBe('A')
    expect(loadProfiles(storage)).toHaveLength(1)
  })

  it('puts everything back when room runs out halfway through a switch', () => {
    const storage = withProfile('p')
    claimStorage(storage, 'A')
    claimStorage(storage, 'B')
    saveProfiles(storage, [{ id: 'q', name: 'q' }])
    storage.setItem(profileKey('q'), 'data of q')
    const stashOfA = storage.getItem(accountStashKey('A'))

    // B is signed in and A comes back, but the last of A's data doesn't fit.
    const realSet = storage.setItem.bind(storage)
    storage.setItem = (key, value) => {
      if (key === profileKey('p')) throw new DOMException('quota', 'QuotaExceededError')
      realSet(key, value)
    }
    expect(() => claimStorage(storage, 'A')).toThrow()
    expect(loadSyncOwner(storage)).toBe('B')
    expect(loadProfiles(storage).map((p) => p.id)).toEqual(['q'])
    expect(storage.getItem(profileKey('q'))).toBe('data of q')
    expect(storage.getItem(profileKey('p'))).toBeNull()
    expect(storage.getItem(accountStashKey('A'))).toBe(stashOfA)
    expect(storage.getItem(accountStashKey('B'))).toBeNull()

    storage.setItem = realSet
    expect(claimStorage(storage, 'A')).toBe(true)
    expect(storage.getItem(profileKey('p'))).toBe('data of p')
  })

  it('brings an account’s stashed data back after another account’s was removed', () => {
    const storage = withProfile('p')
    claimStorage(storage, 'A')
    claimStorage(storage, 'B')
    forgetOwner(storage)
    // What was entered since, without signing in, stays too.
    saveProfiles(storage, [{ id: 'q', name: 'q' }])
    storage.setItem(profileKey('q'), 'data of q')

    expect(claimStorage(storage, 'A')).toBe(true)
    expect(loadProfiles(storage).map((p) => p.id)).toEqual(['p', 'q'])
    expect(storage.getItem(profileKey('p'))).toBe('data of p')
    expect(storage.getItem(profileKey('q'))).toBe('data of q')
    expect(isSwitching(storage)).toBe(false)
  })

  it('leaves both where they were when there is no room to bring it back', () => {
    const storage = withProfile('p')
    claimStorage(storage, 'A')
    claimStorage(storage, 'B')
    forgetOwner(storage)
    saveProfiles(storage, [{ id: 'q', name: 'q' }])
    storage.setItem(profileKey('q'), 'data of q')
    const stash = storage.getItem(accountStashKey('A'))

    const realSet = storage.setItem.bind(storage)
    storage.setItem = (key, value) => {
      if (key === profileKey('p')) throw new DOMException('quota', 'QuotaExceededError')
      realSet(key, value)
    }
    expect(() => claimStorage(storage, 'A')).toThrow()
    expect(loadSyncOwner(storage)).toBeNull()
    expect(loadProfiles(storage).map((p) => p.id)).toEqual(['q'])
    expect(storage.getItem(profileKey('q'))).toBe('data of q')
    expect(storage.getItem(accountStashKey('A'))).toBe(stash)
  })

  it('can be finished after it was cut off at any point', () => {
    for (let cut = 0; ; cut++) {
      const storage = withProfile('p')
      claimStorage(storage, 'A')
      claimStorage(storage, 'B')
      saveProfiles(storage, [{ id: 'q', name: 'q' }])
      storage.setItem(profileKey('q'), 'data of q')

      let left = cut
      const cutOff = <A extends unknown[]>(write: (...args: A) => void) =>
        function (...args: A) {
          if (left-- > 0) write(...args)
        }
      const { setItem, removeItem } = storage
      storage.setItem = cutOff(setItem)
      storage.removeItem = cutOff(removeItem)
      claimStorage(storage, 'A')
      Object.assign(storage, { setItem, removeItem })

      finishSwitch(storage)
      expect(isSwitching(storage)).toBe(false)
      const mine = loadSyncOwner(storage) === 'A' ? 'p' : 'q'
      expect(loadProfiles(storage).map((p) => p.id)).toEqual([mine])
      expect(storage.getItem(profileKey(mine))).toBe(`data of ${mine}`)
      // The other account finds its own data when it comes back.
      const [other, theirs] = mine === 'p' ? ['B', 'q'] : ['A', 'p']
      claimStorage(storage, other!)
      expect(loadProfiles(storage).map((p) => p.id)).toEqual([theirs])
      expect(storage.getItem(profileKey(theirs!))).toBe(`data of ${theirs}`)
      if (left > 0) break
    }
  })
})
