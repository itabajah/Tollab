import { z } from 'zod'
import { appDataSchema, isFromNewerVersion, SUPPORTED_DATA_VERSION } from '@/domain/model'
import type { CloudPayload } from '@/domain/merge'

/**
 * The cloud record wire format. There is a single canonical shape (v3); the
 * writer and reader share `cloudRecordSchema`, which structurally prevents the
 * legacy echo-suppression bug (writer wrote `w`/`c`, reader read
 * `writeId`/`originClientId`).
 */

// Firebase RTDB stores `null` by omitting the key, so on read-back the key is
// absent. `.nullish()` tolerates both an absent key and an explicit null (plain
// `.nullable()` rejects an absent key); the transform normalizes back to null so
// the payload types stay `T | null`. Without this, one null field would make the
// entire cloud record fail to parse and be silently ignored by every client.
const nullableString = z
  .string()
  .nullish()
  .transform((v) => v ?? null)

export const cloudProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  lastModified: nullableString,
  data: appDataSchema.nullish().transform((v) => v ?? null),
})

export const cloudPayloadSchema = z.object({
  activeProfileId: nullableString,
  profiles: z.array(cloudProfileSchema),
  /** Only in the copy kept in this browser; in the cloud it is part of the record. */
  olderWrite: z.string().optional(),
})

export const cloudRecordSchema = z.object({
  v: z.literal(3),
  dataVersion: z.number().default(3),
  updatedAt: z.string(),
  clientId: z.string(),
  writeId: z.string(),
  /**
   * The write this one was merged on top of ('' for the first one). Older builds
   * don't send it, and they can drop data by mistake, so something missing from
   * a record without it is not taken as deleted.
   */
  parentWriteId: nullableString,
  /**
   * The latest write by an older app that this one was built on, however many
   * writes ago. A device that hasn't seen it yet must not take what is missing
   * here as deleted.
   */
  olderWrite: nullableString,
  payload: cloudPayloadSchema,
})

export type CloudRecordV3 = z.infer<typeof cloudRecordSchema>

export function buildCloudRecord(
  payload: CloudPayload,
  clientId: string,
  writeId: string,
  now: Date,
  parentWriteId: string | null = null,
): CloudRecordV3 {
  return {
    v: 3,
    dataVersion: SUPPORTED_DATA_VERSION,
    updatedAt: now.toISOString(),
    clientId,
    writeId,
    parentWriteId,
    olderWrite: payload.olderWrite ?? null,
    payload: {
      activeProfileId: payload.activeProfileId,
      profiles: payload.profiles.map(({ id, name, lastModified, data }) => ({
        id,
        name,
        lastModified,
        data,
      })),
    },
  }
}

export interface NormalizedRecord {
  payload: CloudPayload
  clientId: string | null
  writeId: string | null
  parentWriteId: string | null
  dataVersion: number
}

export type CloudRead =
  | { status: 'empty' }
  | { status: 'ok'; record: NormalizedRecord }
  /** Written by a newer build. */
  | { status: 'newer' }
  /** Not a record this build can parse. */
  | { status: 'damaged' }

/**
 * Reads a raw cloud value. Anything present but unreadable is reported as such
 * and never as empty: treating it as empty would overwrite it.
 */
export function readCloudRecord(raw: unknown): CloudRead {
  if (raw === null || raw === undefined) return { status: 'empty' }
  if (isFromNewerVersion(raw)) return { status: 'newer' }
  const result = cloudRecordSchema.safeParse(raw)
  if (!result.success) return { status: 'damaged' }
  const { clientId, writeId, parentWriteId, dataVersion } = result.data
  const olderWrite = dataVersion < SUPPORTED_DATA_VERSION ? writeId : result.data.olderWrite
  const payload = { ...result.data.payload, olderWrite: olderWrite ?? undefined }
  return { status: 'ok', record: { payload, clientId, writeId, parentWriteId, dataVersion } }
}
