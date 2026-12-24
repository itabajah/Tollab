import {
  buildBackupFile,
  buildExportFile,
  parseImportFile,
  exportFileName,
  ImportError,
} from './exportImport'
import { createEmptyAppData, appDataSchema } from '@/domain/model'

const NOW = '2026-07-04T10:00:00.000Z'

describe('buildExportFile / parseImportFile round-trip', () => {
  it('round-trips a v3 export', () => {
    const data = appDataSchema.parse({
      semesters: [{ id: 's1', name: 'Spring 2026' }],
      settings: {},
      lastModified: NOW,
    })
    const file = buildExportFile('My Profile', data, NOW)
    expect(file.format).toBe('tollab')
    expect(file.version).toBe(3)
    expect(file.exportedAt).toBe(NOW)

    const parsed = parseImportFile(JSON.parse(JSON.stringify(file)))
    expect(parsed).toEqual({
      profiles: [{ name: 'My Profile', active: true, data }],
      unreadable: 0,
    })
  })
})

describe('parseImportFile — rejects non-v3 input', () => {
  it('throws ImportError for unrecognizable and legacy input', () => {
    expect(() => parseImportFile('nonsense')).toThrow(ImportError)
    expect(() => parseImportFile({ foo: 'bar' })).toThrow(ImportError)
    expect(() => parseImportFile(null)).toThrow(ImportError)
    // Legacy shapes are no longer accepted.
    expect(() => parseImportFile({ meta: { version: 1 }, data: { semesters: [] } })).toThrow(
      ImportError,
    )
    expect(() => parseImportFile({ semesters: [{ id: 's', name: 'Spring 2025' }] })).toThrow(
      ImportError,
    )
    expect(() => parseImportFile({ v: 2, d: [] })).toThrow(ImportError)
  })
})

describe('exportFileName', () => {
  it('builds a safe dated filename', () => {
    expect(exportFileName('My Profile!', new Date('2026-07-04T12:00:00'))).toBe(
      'tollab-My_Profile_-2026-07-04.json',
    )
  })

  it('falls back for empty names', () => {
    expect(exportFileName('', new Date('2026-07-04T12:00:00'))).toBe(
      'tollab-export-2026-07-04.json',
    )
  })
})

describe('parseImportFile — validation', () => {
  it('rejects an export with a corrupt data section', () => {
    expect(() =>
      parseImportFile({
        format: 'tollab',
        version: 3,
        profile: { name: 'x' },
        data: { semesters: 'no' },
      }),
    ).toThrow(ImportError)
  })

  it('says so when the file comes from a newer version', () => {
    const file = buildExportFile('Mine', createEmptyAppData(NOW), NOW)
    expect(() => parseImportFile({ ...file, dataVersion: 99 })).toThrow(/newer version/)
    expect(() => parseImportFile({ ...file, version: 4 })).toThrow(/newer version/)
  })

  it('parses an empty export', () => {
    const file = buildExportFile('Empty', createEmptyAppData(NOW), NOW)
    const { profiles } = parseImportFile(JSON.parse(JSON.stringify(file)))
    expect(profiles[0]?.data.semesters).toEqual([])
  })
})

describe('a backup of everything', () => {
  const profile = (name: string) => ({ name, active: false, data: createEmptyAppData(NOW) })
  const reread = (file: unknown) => parseImportFile(JSON.parse(JSON.stringify(file)))

  it('comes back as it was', () => {
    const profiles = [profile('One'), { ...profile('Two'), active: true }]
    expect(reread(buildBackupFile(profiles, NOW))).toEqual({ profiles, unreadable: 0 })
  })

  it('keeps the readable profiles of a damaged file', () => {
    const file = buildBackupFile([profile('One')], NOW)
    expect(reread({ ...file, profiles: [...file.profiles, { name: 'Two' }] })).toMatchObject({
      profiles: [{ name: 'One' }],
      unreadable: 1,
    })
    expect(() => reread({ ...file, profiles: [{ name: 'Two' }] })).toThrow(/damaged/)
    expect(() => reread({ ...file, profiles: undefined })).toThrow(/damaged/)
  })

  it('says so when it comes from a newer version', () => {
    const file = buildBackupFile([profile('One')], NOW)
    expect(() => reread({ ...file, dataVersion: 99 })).toThrow(/newer version/)
  })
})
