import { buildCloudRecord, readCloudRecord, cloudRecordSchema } from './protocol'
import { appDataSchema, type AppData } from '@/domain/model'
import type { CloudPayload } from '@/domain/merge'

const NOW = new Date('2026-07-04T12:00:00Z')

function data(name: string): AppData {
  return appDataSchema.parse({
    semesters: [{ id: 's1', name }],
    settings: {},
    lastModified: NOW.toISOString(),
  })
}

function read(raw: unknown) {
  const result = readCloudRecord(raw)
  return result.status === 'ok' ? result.record : null
}

const payload: CloudPayload = {
  activeProfileId: 'p1',
  profiles: [
    { id: 'p1', name: 'Main', lastModified: NOW.toISOString(), data: data('Spring 2026') },
  ],
}

describe('buildCloudRecord / v3 round-trip', () => {
  it('builds a valid v3 record', () => {
    const record = buildCloudRecord(payload, 'client-a', 'write-1', NOW)
    expect(cloudRecordSchema.safeParse(record).success).toBe(true)
    expect(record.v).toBe(3)
  })

  it('normalizes a v3 record back, preserving echo fields', () => {
    const record = buildCloudRecord(payload, 'client-a', 'write-1', NOW)
    const normalized = read(record)
    expect(normalized).not.toBeNull()
    expect(normalized!.clientId).toBe('client-a')
    expect(normalized!.writeId).toBe('write-1')
    expect(normalized!.payload.profiles[0]!.name).toBe('Main')
  })

  it('still reads a record whose null fields were dropped by Firebase (absent keys)', () => {
    // RTDB stores null by omitting the key; simulate the read-back shape.
    const fromFirebase = {
      v: 3,
      updatedAt: NOW.toISOString(),
      clientId: 'client-a',
      writeId: 'write-1',
      payload: {
        // activeProfileId omitted (was null)
        profiles: [{ id: 'p1', name: 'Main' /* lastModified + data omitted */ }],
      },
    }
    const normalized = read(fromFirebase)
    expect(normalized).not.toBeNull()
    expect(normalized!.payload.activeProfileId).toBeNull()
    expect(normalized!.payload.profiles[0]!.lastModified).toBeNull()
    expect(normalized!.payload.profiles[0]!.data).toBeNull()
  })
})

describe('readCloudRecord — anything it cannot read', () => {
  const status = (raw: unknown) => readCloudRecord(raw).status

  it('only calls missing data empty', () => {
    expect(status(null)).toBe('empty')
    expect(status(undefined)).toBe('empty')
  })

  it('reports junk and legacy (v1/v2) records as damaged, never as empty', () => {
    expect(status('nope')).toBe('damaged')
    expect(status({ foo: 'bar' })).toBe('damaged')
    expect(status({ v: 2, payload: { a: 'p1', p: [] } })).toBe('damaged')
    expect(status({ version: 1, profiles: [] })).toBe('damaged')
  })

  it('recognizes records from a newer version', () => {
    const record = buildCloudRecord(payload, 'client-a', 'write-1', NOW)
    expect(status({ ...record, v: 4 })).toBe('newer')
    expect(status({ ...record, dataVersion: 99 })).toBe('newer')
  })
})
