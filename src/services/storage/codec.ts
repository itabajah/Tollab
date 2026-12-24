import { z } from 'zod'
import {
  appDataSchema,
  isFromNewerVersion,
  SUPPORTED_DATA_VERSION,
  type AppData,
} from '@/domain/model'

/**
 * v3 stored-profile envelope. Unlike the legacy compact codec, v3 stores the
 * full JSON shape — one canonical representation everywhere (store, disk,
 * cloud, export); Zod parse-on-read validates and fills defaults.
 */
const storedProfileSchema = z.object({
  v: z.literal(3),
  dataVersion: z.number().default(3),
  savedAt: z.string(),
  data: appDataSchema,
})

export function encodeStoredProfile(data: AppData, savedAt: string): string {
  return JSON.stringify({ v: 3, dataVersion: SUPPORTED_DATA_VERSION, savedAt, data })
}

export type StoredProfile =
  | { status: 'missing' }
  | {
      status: 'ok'
      data: AppData
      /** Data version of the app that saved it. */
      version: number
    }
  /** Not valid: damaged bytes, or a shape this build can't parse. */
  | { status: 'damaged' }
  /** Written by a newer build. Must not be overwritten. */
  | { status: 'newer' }

export function readStoredProfile(json: string | null): StoredProfile {
  if (json === null) return { status: 'missing' }
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return { status: 'damaged' }
  }
  if (isFromNewerVersion(raw)) return { status: 'newer' }
  const result = storedProfileSchema.safeParse(raw)
  return result.success
    ? { status: 'ok', data: result.data.data, version: result.data.dataVersion }
    : { status: 'damaged' }
}

export function decodeStoredProfile(json: string | null): AppData | null {
  const stored = readStoredProfile(json)
  return stored.status === 'ok' ? stored.data : null
}
