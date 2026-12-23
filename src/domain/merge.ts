import { clampText, SUPPORTED_DATA_VERSION, VALIDATION_LIMITS, type AppData } from '@/domain/model'
import { t } from '@/lib/i18n'
import { fromOlderApp, refillDetails } from './olderApp'
import { restoreDetails } from './restoreDetails'
import { compareIso, mergeAppData, sameContent } from './merge3'

/**
 * The framework-free cloud-merge core. One payload holds every profile of a
 * user; reconciling two of them is a three-way merge against the last copy both
 * sides had in common.
 */

export interface CloudProfile {
  id: string
  name: string
  lastModified: string | null
  data: AppData | null
  /** Data version of the app that saved it in this browser; this build's when left out. */
  dataVersion?: number
}

export interface CloudPayload {
  activeProfileId: string | null
  profiles: CloudProfile[]
  /** The latest write by an older app that this copy was built on. */
  olderWrite?: string | undefined
}

/** The name given to a profile the app creates by itself. */
export const DEFAULT_PROFILE_NAME = 'Default Profile'

/** What to call a profile on screen. The first one is saved with an English name. */
export const profileLabel = (name: string) =>
  name === DEFAULT_PROFILE_NAME ? t.profile.default : name

/**
 * A profile the app created by itself and nobody has used yet. Every fresh
 * browser starts with one, so it must not pile up next to real profiles.
 */
function isPlaceholder(p: CloudProfile): boolean {
  return p.data !== null && p.data.semesters.length === 0 && p.name === DEFAULT_PROFILE_NAME
}

function cleanName(name: string): string {
  return clampText(name.trim(), VALIDATION_LIMITS.PROFILE_NAME_MAX) || 'Profile'
}

/** First name in the `Base`, `Base (2)`, `Base (3)`… sequence not already taken. */
function makeNameUnique(desired: string, taken: Set<string>): string {
  if (!taken.has(desired)) return desired
  for (let counter = 2; ; counter++) {
    const suffix = ` (${counter})`
    const next = clampText(desired, VALIDATION_LIMITS.PROFILE_NAME_MAX - suffix.length) + suffix
    if (!taken.has(next)) return next
  }
}

function sameProfile(a: CloudProfile, b: CloudProfile): boolean {
  if (a.name !== b.name) return false
  if (a.data === null || b.data === null) return a.data === b.data
  return sameContent(a.data, b.data)
}

/** Whether two payloads hold the same profiles, ignoring order and which one is active. */
export function samePayload(a: CloudPayload, b: CloudPayload): boolean {
  const byId = new Map(b.profiles.map((p) => [p.id, p]))
  return (
    a.profiles.length === b.profiles.length &&
    a.profiles.every((p) => {
      const other = byId.get(p.id)
      return other !== undefined && sameProfile(p, other)
    })
  )
}

function mergeProfile(
  base: CloudProfile | undefined,
  local: CloudProfile,
  cloud: CloudProfile,
  now: Date,
  options: PayloadMergeOptions & { unseenOlderWrite: boolean },
): CloudProfile {
  // Data that can't be read here says nothing about what the user wants.
  if (local.data === null) return cloud
  if (cloud.data === null) return local
  const cloudVersion = options.cloudDataVersion ?? SUPPORTED_DATA_VERSION
  const localVersion = local.dataVersion ?? SUPPORTED_DATA_VERSION
  const known = base?.data ?? null
  let localData: AppData
  let cloudData: AppData
  if (known === null) {
    cloudData = restoreDetails(cloud.data, local.data, cloudVersion)
    localData = restoreDetails(local.data, cloudData, localVersion)
  } else {
    localData = fromOlderApp(local.data, known, localVersion)
    cloudData =
      options.unseenOlderWrite && cloudVersion >= SUPPORTED_DATA_VERSION
        ? refillDetails(cloud.data, known, now)
        : fromOlderApp(cloud.data, known, cloudVersion)
  }
  const data = mergeAppData(known, localData, cloudData, now, {
    remoteDeletes: options.cloudDeletes ?? true,
  })
  let name = compareIso(local.lastModified, cloud.lastModified) >= 0 ? local.name : cloud.name
  if (base && local.name === base.name) name = cloud.name
  else if (base && cloud.name === base.name) name = local.name
  return { id: local.id, name, lastModified: data.lastModified, data }
}

export interface PayloadMergeOptions {
  /**
   * The last cloud copy already merged into `local`. Tells a deletion on one
   * side from an addition on the other; without it nothing counts as deleted.
   */
  base?: CloudPayload | null
  /** False when the cloud copy was written by a client that may drop data by mistake. */
  cloudDeletes?: boolean
  /** Data version of the build that wrote the cloud copy; this build's when left out. */
  cloudDataVersion?: number
}

/**
 * Merges two payloads by profile id, and each shared profile item by item (see
 * {@link mergeAppData}). A deleted profile stays deleted unless the other side
 * changed it since. Unused default profiles are dropped once there is a real
 * one, colliding names get numeric suffixes, and the active profile resolves to
 * local → cloud → first survivor. Pure: inputs are never mutated.
 */
export function mergePayloads(
  local: CloudPayload,
  cloud: CloudPayload,
  now: Date,
  mergeOptions: PayloadMergeOptions = {},
): CloudPayload {
  // An empty cloud was never written or was wiped. Neither is a request to
  // delete everything on this device.
  const base = cloud.profiles.length > 0 ? (mergeOptions.base ?? null) : null
  // An older app wrote in between, and may have dropped things on the way.
  const unseenOlderWrite =
    base !== null && cloud.olderWrite !== undefined && cloud.olderWrite !== base.olderWrite
  const options = {
    ...mergeOptions,
    unseenOlderWrite,
    cloudDeletes: mergeOptions.cloudDeletes !== false && !unseenOlderWrite,
  }
  const index = (payload: CloudPayload | null) =>
    new Map(
      (payload?.profiles ?? [])
        .filter((p) => p.id)
        .map((p) => [p.id, { ...p, name: cleanName(p.name) }] as const),
    )
  const [b, l, c] = [index(base), index(local), index(cloud)]

  const survivors: CloudProfile[] = []
  for (const id of new Set([...l.keys(), ...c.keys()])) {
    const [before, mine, theirs] = [b.get(id), l.get(id), c.get(id)]
    if (mine && theirs) {
      survivors.push(mergeProfile(before, mine, theirs, now, options))
      continue
    }
    const only = (mine ?? theirs)!
    // On the other side it was deleted, if that side ever had it.
    const deleted = before !== undefined && (theirs !== undefined || options.cloudDeletes)
    if (!deleted || !sameProfile(only, before)) survivors.push(only)
  }

  const used = survivors.filter((p) => !isPlaceholder(p) || b.has(p.id))
  const taken = new Set<string>()
  const profiles = (used.length > 0 ? used : survivors.slice(0, 1)).map((profile) => {
    const name = makeNameUnique(profile.name, taken)
    taken.add(name)
    return { ...profile, name }
  })

  const has = (id: string | null) => profiles.some((p) => p.id === id)
  const activeProfileId =
    [local.activeProfileId, cloud.activeProfileId].find(has) ?? profiles[0]?.id ?? null
  return { activeProfileId, profiles }
}
