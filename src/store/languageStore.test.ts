import { setMessages, t } from '@/lib/i18n'
import { en } from '@/lib/i18n/en'
import { STORAGE_KEYS } from '@/services/storage/keys'
import { createMemoryStorage } from '@/services/storage/localStore'
import { createSession } from './session'

afterEach(() => setMessages(en))

const open = async (storage = createMemoryStorage(), deviceLanguages = ['he-IL', 'en']) => {
  const session = createSession({ storage, deviceLanguages })
  await session.language.getState().open()
  return { storage, language: session.language }
}

describe('the language', () => {
  it('follows the browser on a first visit', async () => {
    const { language } = await open()
    expect(language.getState().language).toBe('he')
    expect(t.common.save).toBe('שמירה')
  })

  it('is English when the browser asks for one Tollab does not have', async () => {
    const { language } = await open(createMemoryStorage(), ['fr', 'de'])
    expect(language.getState().language).toBe('en')
  })

  it('stays English for whoever used Tollab before it had others', async () => {
    const storage = createMemoryStorage()
    createSession({ storage })
    storage.removeItem(STORAGE_KEYS.LANGUAGE)

    const { language } = await open(storage)
    expect(language.getState().language).toBe('en')
  })

  it('stays the same when the browser changes its language later', async () => {
    const { storage } = await open()
    const { language } = await open(storage, ['ar'])
    expect(language.getState().language).toBe('he')
  })

  it('is remembered once chosen', async () => {
    const { storage, language } = await open()
    expect(await language.getState().choose('ar')).toBe(true)
    expect(t.common.save).toBe('حفظ')
    const again = await open(storage)
    expect(again.language.getState().language).toBe('ar')
  })

  it('ends on the last one chosen, however long each takes to load', async () => {
    const { language } = await open()
    const { choose } = language.getState()
    await Promise.all([choose('ar'), choose('en')])
    expect(language.getState().language).toBe('en')
    expect(t.common.save).toBe('Save')
  })

  it('works when the browser keeps nothing', async () => {
    const storage = createMemoryStorage()
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    const { language } = await open(storage)
    expect(await language.getState().choose('ar')).toBe(true)
    expect(language.getState().language).toBe('ar')
  })
})
