import type { AppData } from './model'
import { deepEqual } from '@/lib/deepEqual'

/**
 * Orders two ISO timestamps the way the legacy sync did: a present value beats a
 * missing one, two missing/unparseable values compare equal, otherwise it is a
 * plain chronological comparison. Returns <0 when `a` is older, >0 when newer,
 * 0 when equal or indeterminate.
 */
export function compareIso(a: string | null, b: string | null): number {
  if (!a && !b) return 0
  if (!a) return -1
  if (!b) return 1
  const at = Date.parse(a)
  const bt = Date.parse(b)
  if (Number.isNaN(at) && Number.isNaN(bt)) return 0
  if (Number.isNaN(at)) return -1
  if (Number.isNaN(bt)) return 1
  return at - bt
}

/**
 * Three-way merge: given the last state both sides agreed on (`base`), a change
 * made on only one side always survives, and so does a deletion. Without a base
 * nothing can be recognized as a deletion, so the result is the union.
 */
export interface Merge3Options {
  /** Which side wins when both changed the same single value. */
  prefer: 'local' | 'remote'
  /** False keeps items missing from the remote, e.g. when an old client wrote it. */
  remoteDeletes?: boolean
}

type Json = Record<string, unknown>

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

const keyOf = (item: unknown): unknown => (isObject(item) ? item.id : item)

/** A list whose items can be matched up: unique strings, or objects with a unique `id`. */
function isKeyedList(v: unknown): v is unknown[] {
  if (!Array.isArray(v)) return false
  const keys = new Set(v.map(keyOf))
  return keys.size === v.length && [...keys].every((key) => typeof key === 'string')
}

function mergeLists(base: unknown, local: unknown, remote: unknown, options: Merge3Options) {
  const byId = (list: unknown) =>
    new Map((isKeyedList(list) ? list : []).map((item) => [keyOf(item) as string, item] as const))
  const [b, l, r] = [byId(base), byId(local), byId(remote)]
  const merged = new Map<string, unknown>()
  for (const id of new Set([...l.keys(), ...r.keys()])) {
    const item = mergeValue(b.get(id), l.get(id), r.get(id), options)
    if (item !== undefined) merged.set(id, item)
  }

  // Follow the side that reordered; the other side's new items go after the
  // item they followed there.
  const common = (list: Map<string, unknown>) =>
    [...list.keys()].filter((id) => b.has(id) && l.has(id) && r.has(id))
  const localMoved = !deepEqual(common(l), common(b))
  const remoteMoved = !deepEqual(common(r), common(b))
  const followRemote =
    base === undefined || localMoved === remoteMoved ? options.prefer === 'remote' : remoteMoved
  const [lead, other] = followRemote ? [r, l] : [l, r]
  const order = [...lead.keys()]
  let previous = -1
  for (const id of other.keys()) {
    const at = order.indexOf(id)
    if (at !== -1) {
      previous = at
    } else {
      previous += 1
      order.splice(previous, 0, id)
    }
  }
  return order.filter((id) => merged.has(id)).map((id) => merged.get(id))
}

function mergeValue(
  base: unknown,
  local: unknown,
  remote: unknown,
  options: Merge3Options,
): unknown {
  if (deepEqual(local, remote)) return local
  if (base !== undefined) {
    if (deepEqual(remote, base)) return local
    if (deepEqual(local, base)) {
      if (options.remoteDeletes !== false) return remote
      // Items may be missing from anywhere inside, so look at each part.
      if (remote === undefined) return local
      if (!isKeyedList(remote) && !isObject(remote)) return remote
    }
  }
  // An edit beats a deletion, and an item only one side has is an addition.
  if (local === undefined) return remote
  if (remote === undefined) return local
  if (isKeyedList(local) && isKeyedList(remote)) return mergeLists(base, local, remote, options)
  if (isObject(local) && isObject(remote)) {
    const from = isObject(base) ? base : {}
    const out: Json = {}
    for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const value = mergeValue(from[key], local[key], remote[key], options)
      if (value !== undefined) out[key] = value
    }
    return out
  }
  return options.prefer === 'remote' ? remote : local
}

/** Same content, whenever it was saved. */
export function sameContent(a: AppData, b: AppData): boolean {
  return deepEqual({ ...a, lastModified: '' }, { ...b, lastModified: '' })
}

/** A timestamp from a clock that runs ahead must not win every future conflict. */
const notInFuture = (iso: string, now: Date) =>
  compareIso(iso, now.toISOString()) > 0 ? now.toISOString() : iso

/**
 * Merges two versions of one profile. When both changed the same field, the
 * version saved later wins it. The result is stamped `now` only if it differs
 * from both inputs.
 */
export function mergeAppData(
  base: AppData | null,
  local: AppData,
  remote: AppData,
  now: Date,
  options: Pick<Merge3Options, 'remoteDeletes'> = {},
): AppData {
  const localAt = notInFuture(local.lastModified, now)
  const remoteAt = notInFuture(remote.lastModified, now)
  const merged = mergeValue(base ?? undefined, local, remote, {
    ...options,
    prefer: compareIso(localAt, remoteAt) >= 0 ? 'local' : 'remote',
  }) as AppData
  if (sameContent(merged, remote)) return remote
  if (sameContent(merged, local)) return local
  return { ...merged, lastModified: now.toISOString() }
}
