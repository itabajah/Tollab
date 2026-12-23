import { z } from 'zod'
import {
  appDataSchema,
  isFromNewerVersion,
  SUPPORTED_DATA_VERSION,
  type AppData,
} from '@/domain/model'

export class ImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportError'
  }
}

const exportFileSchemaV3 = z.object({
  format: z.literal('tollab'),
  version: z.literal(3),
  exportedAt: z.string().optional(),
  profile: z.object({ name: z.string() }).optional(),
  data: appDataSchema,
})

export interface ExportFileV3 {
  format: 'tollab'
  version: 3
  dataVersion: number
  exportedAt: string
  profile: { name: string }
  data: AppData
}

export function buildExportFile(
  profileName: string,
  data: AppData,
  exportedAt: string,
): ExportFileV3 {
  return {
    format: 'tollab',
    version: 3,
    dataVersion: SUPPORTED_DATA_VERSION,
    exportedAt,
    profile: { name: profileName },
    data,
  }
}

/** A profile as it goes into a file and comes out of it. */
export interface SavedProfile {
  name: string
  /** It was the open one. */
  active: boolean
  data: AppData
}

/**
 * Every profile in one file. The format has a name of its own, so that a version
 * that only knows single profiles refuses the file instead of reading a part.
 */
export interface BackupFile {
  format: 'tollab-backup'
  version: 3
  dataVersion: number
  exportedAt: string
  profiles: SavedProfile[]
}

export function buildBackupFile(profiles: SavedProfile[], exportedAt: string): BackupFile {
  return {
    format: 'tollab-backup',
    version: 3,
    dataVersion: SUPPORTED_DATA_VERSION,
    exportedAt,
    profiles,
  }
}

const savedProfileSchema = z.object({
  name: z.string().catch(''),
  active: z.boolean().catch(false),
  data: appDataSchema,
})

export interface ParsedImport {
  profiles: SavedProfile[]
  /** How many more the file holds that can't be read. */
  unreadable: number
}

const DAMAGED = 'This file is damaged and can’t be read.'

/** Reads a backup of everything, or a file with one profile from any version. */
export function parseImportFile(raw: unknown): ParsedImport {
  const obj = (typeof raw === 'object' ? raw : null) as Record<string, unknown> | null
  if (obj?.format !== 'tollab' && obj?.format !== 'tollab-backup') {
    throw new ImportError('This is not a Tollab backup.')
  }
  if (isFromNewerVersion(obj)) {
    throw new ImportError('This file is from a newer version of Tollab. Reload the page and retry.')
  }

  if (obj.format === 'tollab') {
    const result = exportFileSchemaV3.safeParse(obj)
    if (!result.success) throw new ImportError(DAMAGED)
    const { profile, data } = result.data
    return { profiles: [{ name: profile?.name ?? '', active: true, data }], unreadable: 0 }
  }

  const entries = Array.isArray(obj.profiles) ? (obj.profiles as unknown[]) : []
  const profiles = entries.flatMap((entry) => savedProfileSchema.safeParse(entry).data ?? [])
  if (profiles.length === 0) throw new ImportError(DAMAGED)
  return { profiles, unreadable: entries.length - profiles.length }
}

/** `tollab-<safe name>-<YYYY-MM-DD>.json`, matching the legacy convention. */
export function exportFileName(profileName: string, now: Date): string {
  const safe = profileName.replace(/[^A-Za-z0-9-]/g, '_').slice(0, 100)
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `tollab-${safe || 'export'}-${yyyy}-${mm}-${dd}.json`
}
