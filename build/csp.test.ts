import { CORS_PROXIES } from '@/services/importers/corsProxy'
import { contentSecurityPolicy, PUBLIC_PROXY_ORIGINS } from './csp'

const FIREBASE = {
  VITE_FIREBASE_DATABASE_URL: 'https://app-default-rtdb.europe-west1.firebasedatabase.app',
  VITE_FIREBASE_AUTH_DOMAIN: 'app.firebaseapp.com',
}

function directive(env: Record<string, string>, name: string): string[] {
  const found = contentSecurityPolicy(env)
    .split('; ')
    .find((d) => d.startsWith(`${name} `))
  return found!.split(' ').slice(1)
}

describe('contentSecurityPolicy', () => {
  it('never allows inline scripts or eval', () => {
    const script = directive(FIREBASE, 'script-src')
    expect(script).not.toContain("'unsafe-inline'")
    expect(script).not.toContain("'unsafe-eval'")
    expect(script).not.toContain('https:')
  })

  it('allows our own import proxy, and then not the public ones', () => {
    const env = { VITE_CORS_PROXY: 'https://proxy.example.workers.dev/?url={url}' }
    const connect = directive(env, 'connect-src')
    expect(connect).toContain('https://proxy.example.workers.dev')
    for (const origin of PUBLIC_PROXY_ORIGINS) expect(connect).not.toContain(origin)
  })

  it('allows exactly the public proxies the app uses when none is set', () => {
    const used = CORS_PROXIES.map((make) => new URL(make('https://a.b/')).origin)
    expect(PUBLIC_PROXY_ORIGINS).toEqual(used)
    expect(directive({}, 'connect-src')).toEqual(expect.arrayContaining(used))
  })

  it('allows the assistant’s address only when there is one', () => {
    const env = { VITE_ASSISTANT_URL: 'https://a.kotama.run/api/v1/prod/agents/x' }
    expect(directive(env, 'connect-src')).toContain('https://a.kotama.run')
    const own = directive({ VITE_ASSISTANT_URL: '/__assistant' }, 'connect-src')
    expect(own).toEqual(directive({}, 'connect-src'))
  })

  it('accepts a proxy on the site itself, as in the Windows copy', () => {
    expect(directive({ VITE_CORS_PROXY: '/__cors?url={url}' }, 'connect-src')).toEqual([
      "'self'",
      'https://raw.githubusercontent.com',
    ])
  })

  it('allows Firebase only in a build that has it', () => {
    expect(contentSecurityPolicy({})).not.toMatch(/firebase|googleapis/)
    expect(directive(FIREBASE, 'connect-src')).toEqual(
      expect.arrayContaining([
        'https://*.europe-west1.firebasedatabase.app',
        'wss://*.europe-west1.firebasedatabase.app',
        'https://identitytoolkit.googleapis.com',
        'https://securetoken.googleapis.com',
      ]),
    )
    expect(directive(FIREBASE, 'script-src')).toContain('https://apis.google.com')
    expect(directive(FIREBASE, 'frame-src')).toContain('https://app.firebaseapp.com')
  })
})
