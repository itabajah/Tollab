import {
  DEFAULT_PROFILE_NAME,
  mergePayloads,
  samePayload,
  type CloudPayload,
  type CloudProfile,
} from './merge'
import { compareIso } from './merge3'
import { appDataSchema, createEmptyAppData, type AppData } from './model'

const NOW = new Date('2026-07-04T12:00:00Z')

function dataAt(iso: string, semesterName = 'Spring 2026'): AppData {
  return appDataSchema.parse({
    semesters: [{ id: 's1', name: semesterName }],
    settings: {},
    lastModified: iso,
  })
}

function profile(id: string, name: string, iso: string | null, data: AppData | null): CloudProfile {
  return { id, name, lastModified: iso, data }
}

const one = (p: CloudProfile): CloudPayload => ({ activeProfileId: p.id, profiles: [p] })
const ids = (payload: CloudPayload) => payload.profiles.map((p) => p.id)

describe('compareIso', () => {
  it('orders present before missing and compares chronologically', () => {
    expect(compareIso(null, null)).toBe(0)
    expect(compareIso(null, '2026-01-01T00:00:00Z')).toBeLessThan(0)
    expect(compareIso('2026-01-01T00:00:00Z', null)).toBeGreaterThan(0)
    expect(compareIso('2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z')).toBeLessThan(0)
    expect(compareIso('bad', 'also-bad')).toBe(0)
  })
})

describe('mergePayloads', () => {
  it('frees a renamed profile’s old name so a later distinct profile keeps it (no spurious suffix)', () => {
    const local: CloudPayload = {
      activeProfileId: '1',
      profiles: [profile('1', 'Uni', '2026-01-01T00:00:00Z', dataAt('2026-01-01T00:00:00Z'))],
    }
    const cloud: CloudPayload = {
      activeProfileId: '1',
      profiles: [
        // id 1 is newer on the cloud and renamed → wins, freeing the name 'Uni'.
        profile('1', 'Renamed', '2026-02-01T00:00:00Z', dataAt('2026-02-01T00:00:00Z')),
        // A genuinely-distinct profile that owns 'Uni' — must NOT become 'Uni (2)'.
        profile('2', 'Uni', '2026-01-01T00:00:00Z', dataAt('2026-01-01T00:00:00Z')),
      ],
    }
    const merged = mergePayloads(local, cloud, NOW)
    const byId = new Map(merged.profiles.map((p) => [p.id, p.name]))
    expect(byId.get('1')).toBe('Renamed')
    expect(byId.get('2')).toBe('Uni')
  })

  it('unions distinct profiles from both sides', () => {
    const local: CloudPayload = {
      activeProfileId: 'a',
      profiles: [profile('a', 'Alpha', NOW.toISOString(), dataAt(NOW.toISOString()))],
    }
    const cloud: CloudPayload = {
      activeProfileId: 'b',
      profiles: [profile('b', 'Beta', NOW.toISOString(), dataAt(NOW.toISOString()))],
    }
    const merged = mergePayloads(local, cloud, NOW)
    expect(merged.profiles.map((p) => p.id).sort()).toEqual(['a', 'b'])
    expect(merged.activeProfileId).toBe('a') // local preferred
  })

  it('keeps the newer side for a shared profile (cloud newer)', () => {
    const local: CloudPayload = {
      activeProfileId: 'a',
      profiles: [
        profile('a', 'Local', '2026-01-01T00:00:00Z', dataAt('2026-01-01T00:00:00Z', 'Old')),
      ],
    }
    const cloud: CloudPayload = {
      activeProfileId: 'a',
      profiles: [
        profile('a', 'Cloud', '2026-06-01T00:00:00Z', dataAt('2026-06-01T00:00:00Z', 'New')),
      ],
    }
    const merged = mergePayloads(local, cloud, NOW)
    expect(merged.profiles[0]!.data!.semesters[0]!.name).toBe('New')
  })

  it('favours local on a timestamp tie', () => {
    const iso = '2026-03-01T00:00:00Z'
    const local: CloudPayload = {
      activeProfileId: 'a',
      profiles: [profile('a', 'Local', iso, dataAt(iso, 'LocalWins'))],
    }
    const cloud: CloudPayload = {
      activeProfileId: 'a',
      profiles: [profile('a', 'Cloud', iso, dataAt(iso, 'CloudLoses'))],
    }
    expect(mergePayloads(local, cloud, NOW).profiles[0]!.data!.semesters[0]!.name).toBe('LocalWins')
  })

  it('fills a fresh empty copy of a profile from the cloud', () => {
    const iso = NOW.toISOString()
    const local = one(profile('a', 'Real', iso, createEmptyAppData(iso)))
    const cloud = one(
      profile('a', 'Real', '2026-01-01T00:00:00Z', dataAt('2026-01-01T00:00:00Z', 'Cloud')),
    )
    expect(mergePayloads(local, cloud, NOW).profiles[0]!.data!.semesters[0]!.name).toBe('Cloud')
  })

  describe('unused default profiles', () => {
    const iso = NOW.toISOString()
    const unused = (id: string) => profile(id, DEFAULT_PROFILE_NAME, iso, createEmptyAppData(iso))
    const real = profile('r', 'Uni', iso, dataAt(iso))

    it('disappear once there is a real profile, on either side', () => {
      expect(ids(mergePayloads(one(unused('x')), one(real), NOW))).toEqual(['r'])
      expect(ids(mergePayloads(one(real), one(unused('x')), NOW))).toEqual(['r'])
    })

    it('stay when there is nothing else', () => {
      const none: CloudPayload = { activeProfileId: null, profiles: [] }
      expect(ids(mergePayloads(one(unused('x')), none, NOW))).toEqual(['x'])
      expect(ids(mergePayloads(one(unused('x')), one(unused('y')), NOW))).toHaveLength(1)
    })

    it('are not confused with an empty profile the user created', () => {
      const created = profile('n', 'Second degree', iso, createEmptyAppData(iso))
      expect(ids(mergePayloads(one(created), one(real), NOW))).toEqual(['n', 'r'])
    })
  })

  describe('deleted profiles', () => {
    const iso = '2026-03-01T00:00:00Z'
    const a = profile('a', 'A', iso, dataAt(iso))
    const b = profile('b', 'B', iso, dataAt(iso))
    const edited = { ...b, data: dataAt('2026-03-02T00:00:00Z', 'Edited') }
    const both: CloudPayload = { activeProfileId: 'a', profiles: [a, b] }

    it('stay deleted, whichever side deleted them', () => {
      expect(ids(mergePayloads(one(a), both, NOW, { base: both }))).toEqual(['a'])
      expect(ids(mergePayloads(both, one(a), NOW, { base: both }))).toEqual(['a'])
    })

    it('come back when the other side changed them since', () => {
      const changed: CloudPayload = { activeProfileId: 'a', profiles: [a, edited] }
      expect(ids(mergePayloads(one(a), changed, NOW, { base: both }))).toEqual(['a', 'b'])
      expect(ids(mergePayloads(changed, one(a), NOW, { base: both }))).toEqual(['a', 'b'])
    })

    it('are not inferred from an old client’s record or a wiped cloud', () => {
      const old = { base: both, cloudDeletes: false }
      expect(ids(mergePayloads(both, one(a), NOW, old))).toEqual(['a', 'b'])
      const wiped: CloudPayload = { activeProfileId: null, profiles: [] }
      expect(ids(mergePayloads(both, wiped, NOW, { base: both }))).toEqual(['a', 'b'])
    })
  })

  it('keeps a rename made on one side together with edits made on the other', () => {
    const iso = '2026-03-01T00:00:00Z'
    const base = one(profile('a', 'Uni', iso, dataAt(iso, 'Old')))
    const renamed = one(profile('a', 'Technion', iso, dataAt(iso, 'Old')))
    const later = '2026-04-01T00:00:00Z'
    const edited = one(profile('a', 'Uni', later, dataAt(later, 'New')))
    for (const [l, c] of [
      [renamed, edited],
      [edited, renamed],
    ] as const) {
      const [merged] = mergePayloads(l, c, NOW, { base }).profiles
      expect(merged!.name).toBe('Technion')
      expect(merged!.data!.semesters[0]!.name).toBe('New')
    }
  })

  it('takes the readable side when one side has no data', () => {
    const iso = NOW.toISOString()
    const unreadable = one(profile('a', 'A', null, null))
    const fine = one(profile('a', 'A', iso, dataAt(iso)))
    const options = { base: fine }
    expect(mergePayloads(unreadable, fine, NOW, options).profiles[0]!.data).not.toBeNull()
    expect(mergePayloads(fine, unreadable, NOW, options).profiles[0]!.data).not.toBeNull()
  })

  it('compares payloads by content, not by order or active profile', () => {
    const iso = NOW.toISOString()
    const [a, b] = [profile('a', 'A', iso, dataAt(iso)), profile('b', 'B', null, null)]
    const x: CloudPayload = { activeProfileId: 'a', profiles: [a, b] }
    expect(samePayload(x, { activeProfileId: 'b', profiles: [b, a] })).toBe(true)
    expect(samePayload(x, { ...x, profiles: [a, { ...b, name: 'C' }] })).toBe(false)
    expect(samePayload(x, { ...x, profiles: [a, { ...a, id: 'c' }] })).toBe(false)
  })

  it('de-dupes colliding names across ids with numeric suffixes', () => {
    const local: CloudPayload = {
      activeProfileId: 'a',
      profiles: [profile('a', 'Uni', NOW.toISOString(), dataAt(NOW.toISOString()))],
    }
    const cloud: CloudPayload = {
      activeProfileId: 'b',
      profiles: [profile('b', 'Uni', NOW.toISOString(), dataAt(NOW.toISOString()))],
    }
    const names = mergePayloads(local, cloud, NOW).profiles.map((p) => p.name)
    expect(names).toContain('Uni')
    expect(names).toContain('Uni (2)')
  })

  it('resolves active to cloud when the local active is empty/dropped', () => {
    const local: CloudPayload = {
      activeProfileId: 'empty',
      profiles: [
        profile(
          'empty',
          DEFAULT_PROFILE_NAME,
          NOW.toISOString(),
          createEmptyAppData(NOW.toISOString()),
        ),
      ],
    }
    const cloud: CloudPayload = {
      activeProfileId: 'b',
      profiles: [profile('b', 'Beta', NOW.toISOString(), dataAt(NOW.toISOString()))],
    }
    expect(mergePayloads(local, cloud, NOW).activeProfileId).toBe('b')
  })
})
