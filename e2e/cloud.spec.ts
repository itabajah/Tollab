import { expect, test, type Page } from '@playwright/test'
import { seedProfile } from './seed'

const semester = {
  id: 's1',
  name: 'Winter 2026-2027',
  courses: [{ id: 'c1', name: 'Logic', color: 'hsl(120, 45%, 50%)' }],
}

/** Stands in for Google's sign-in helper, https://apis.google.com/js/api.js. */
const googleHelper = `
  window.gapi = {
    load: (name, { callback }) => callback(),
    iframes: {
      CROSS_ORIGIN_IFRAMES_FILTER: {},
      Iframe: function () {},
      getContext: () => ({
        open: ({ url }, opened) => {
          const frame = document.createElement('iframe')
          frame.src = url
          document.body.append(frame)
          return opened({
            restyle: async () => {},
            ping: async (done) => done(),
            register: (name, handler) => { window[name] = handler },
            send: (name, message, answer) => {
              setTimeout(() => answer([{ webStorageSupport: true }]))
            },
          })
        },
      }),
    },
  }
  window[new URL(document.currentScript.src).searchParams.get('onload')]()
`

/** Answers for Google and Firebase. The security policy still decides what the page may ask. */
async function fakeGoogle(page: Page) {
  const context = page.context()
  await context.route(/^https:/, (route) => route.abort())
  await context.route('https://apis.google.com/js/api.js*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: googleHelper }),
  )
  await context.route('https://tollab-test.firebaseapp.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Google</p>' }),
  )
  await context.route('https://identitytoolkit.googleapis.com/**', (route) => {
    const url = route.request().url()
    const answer = (json: unknown) =>
      route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } })
    const user = { localId: 'u1', email: 'me@example.com' }
    if (url.includes('signInWithIdp')) {
      const tokens = { idToken: 'a.b.c', refreshToken: 'r', expiresIn: '3600' }
      return answer({ ...user, ...tokens, providerId: 'google.com' })
    }
    if (url.includes('accounts:lookup')) return answer({ users: [user] })
    return answer({ authorizedDomains: ['localhost'] })
  })
}

test('signing in with Google works under the security policy', async ({ page }) => {
  const blocked: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) blocked.push(message.text())
  })
  await fakeGoogle(page)
  await seedProfile(page, [semester])
  await page.goto('/')
  await page.getByRole('button', { name: /^Settings/ }).click()
  const opening = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Sign in with Google' }).click()
  const popup = await opening
  await popup.waitForURL('https://tollab-test.firebaseapp.com/__/auth/handler*')

  // What the window reports back once the student has picked an account.
  const eventId = new URL(popup.url()).searchParams.get('eventId')
  await page.evaluate((id) => {
    const report = (window as unknown as { authEvent: (event: unknown) => void }).authEvent
    const urlResponse = 'https://tollab-test.firebaseapp.com/__/auth/handler?code=1'
    const result = { type: 'signInViaPopup', eventId: id, urlResponse, sessionId: 's' }
    report({ authEvent: { ...result, postBody: null, tenantId: null } })
  }, eventId)
  await expect(page.getByText('me@example.com')).toBeVisible()
  expect(blocked).toEqual([])
})

for (const language of ['en', 'he', 'ar']) {
  test(`the icons of the side menu keep their shape in ${language}`, async ({ page }) => {
    await fakeGoogle(page)
    await page.addInitScript((value) => localStorage.setItem('tollab:v3:language', value), language)
    await seedProfile(page, [semester])
    await page.goto('/')
    const icons = page.getByRole('complementary').locator('svg:visible')
    await expect(icons).not.toHaveCount(0)
    const sizes = await icons.evaluateAll((all) =>
      all.map((icon) => icon.getBoundingClientRect()).map(({ width, height }) => [width, height]),
    )
    for (const [width, height] of sizes) expect(width).toBeCloseTo(height!, 0)
  })
}
