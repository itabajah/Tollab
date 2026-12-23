import { expect, test } from '@playwright/test'

test('the browser blocks scripts and connections the site does not use', async ({ page }) => {
  await page.route('https://elsewhere.example/**', (route) => route.fulfill({ body: '' }))
  await page.goto('/')
  const blocked = await page.evaluate(async () => {
    const seen: string[] = []
    document.addEventListener('securitypolicyviolation', (e) => seen.push(e.effectiveDirective))
    const inline = document.createElement('script')
    inline.textContent = 'window.injected = true'
    document.body.append(inline)
    await fetch('https://elsewhere.example/').catch(() => {})
    await new Promise((resolve) => setTimeout(resolve, 100))
    return { seen, ran: 'injected' in window }
  })
  expect(blocked.ran).toBe(false)
  expect(blocked.seen).toEqual(expect.arrayContaining(['script-src-elem', 'connect-src']))
})
