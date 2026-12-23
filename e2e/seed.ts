import type { Page } from '@playwright/test'

/** Puts one profile into the browser's storage before the app starts. The app fills in defaults. */
export async function seedProfile(page: Page, semesters: unknown[]) {
  await page.addInitScript((data) => {
    if (localStorage.getItem('tollab:v3:profiles')) return // a reload keeps what the app saved
    const savedAt = data.lastModified
    localStorage.setItem('tollab:v3:profiles', JSON.stringify([{ id: 'p1', name: 'Me' }]))
    localStorage.setItem('tollab:v3:active', 'p1')
    localStorage.setItem('tollab:v3:profile:p1', JSON.stringify({ v: 3, savedAt, data }))
  }, seedData(semesters))
}

const seedData = (semesters: unknown[]) => ({
  semesters,
  settings: {},
  lastModified: '2026-03-02T11:00:00.000Z',
})
