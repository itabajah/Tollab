import { createMemoryStorage } from '@/services/storage/localStore'
import { STORAGE_KEYS } from '@/services/storage/keys'
import { createStudyTimerStore, remainingMs, studiedMs } from './studyTimerStore'

const target = {
  profileId: 'p',
  semesterId: 's',
  session: { id: 'a@d', examId: 'a', date: '2026-12-23', hours: 1 },
}

describe('study timer', () => {
  it('does not count pauses, and survives a reload', () => {
    const storage = createMemoryStorage()
    let now = 0
    createStudyTimerStore(storage, () => now)
      .getState()
      .start(target)
    now = 600_000
    const reloaded = createStudyTimerStore(storage, () => now)
    reloaded.getState().pause()
    now = 5_000_000
    expect(studiedMs(reloaded.getState().timer!, now)).toBe(600_000)
    reloaded.getState().resume()
    now += 600_000
    expect(remainingMs(reloaded.getState().timer!, now)).toBe(2_400_000)
    reloaded.getState().clear()
    expect(createStudyTimerStore(storage, () => now).getState().timer).toBeNull()
  })

  it('ignores a damaged copy', () => {
    const storage = createMemoryStorage()
    storage.setItem(STORAGE_KEYS.STUDY_TIMER, '{"profileId":1}')
    expect(createStudyTimerStore(storage, () => 0).getState().timer).toBeNull()
  })
})
