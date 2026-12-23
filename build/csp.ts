import type { Plugin } from 'vite'

/**
 * The Content Security Policy of the built site: what a page may load, run and
 * connect to. A browser enforces it, so a script that gets into the page some
 * day can neither run from elsewhere nor send data there.
 *
 * GitHub Pages can't send headers, so it is a <meta> tag. Anything new the app
 * loads from another site has to be added here; `pnpm dev` doesn't apply it, the
 * built site (`pnpm build && pnpm preview`) does.
 */

/** The public proxies of corsProxy.ts, used when no proxy of our own is set. */
export const PUBLIC_PROXY_ORIGINS = ['https://proxy.cors.sh', 'https://api.allorigins.win']

type Env = Record<string, string | undefined>

function hostOf(url: string | undefined): string | null {
  try {
    return new URL(url ?? '').host
  } catch {
    return null
  }
}

/** The proxy imports go through. One on the site's own address needs no entry. */
function proxyOrigins(template: string | undefined): string[] {
  if (!template) return PUBLIC_PROXY_ORIGINS
  const host = hostOf(template.replace('{url}', ''))
  return host ? [new URL(template.replace('{url}', '')).origin] : []
}

export function contentSecurityPolicy(env: Env): string {
  const script = ["'self'"]
  const connect = [
    "'self'",
    'https://raw.githubusercontent.com', // the Technion catalog
    ...proxyOrigins(env.VITE_CORS_PROXY),
  ]
  // The players of videoEmbed.ts.
  const frame = [
    'https://www.youtube.com',
    'https://*.panopto.com',
    'https://*.panopto.eu',
    'https://*.technion.ac.il',
  ]

  // On the site's own address it needs no entry.
  const assistant = hostOf(env.VITE_ASSISTANT_URL)
  if (assistant) connect.push(`https://${assistant}`)

  const database = hostOf(env.VITE_FIREBASE_DATABASE_URL)
  if (database && env.VITE_FIREBASE_AUTH_DOMAIN) {
    // Firebase moves a connection to another server of the same region.
    const servers = `*.${database.split('.').slice(1).join('.')}`
    connect.push(
      `https://${servers}`,
      `wss://${servers}`,
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      'https://apis.google.com',
    )
    // Google's sign-in helper, and the script-based connection the database
    // falls back to where web sockets are blocked.
    script.push('https://apis.google.com', `https://${servers}`)
    frame.push(`https://${env.VITE_FIREBASE_AUTH_DOMAIN}`)
  }

  return [
    "default-src 'none'",
    `script-src ${script.join(' ')}`,
    // The dialogs and menus add <style> elements of their own.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src ${connect.join(' ')}`,
    // Draws the pages of a PDF for the assistant.
    "worker-src 'self'",
    `frame-src ${frame.join(' ')}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}

export function cspPlugin(): Plugin {
  let policy = ''
  return {
    name: 'tollab-csp',
    apply: 'build',
    configResolved(config) {
      policy = contentSecurityPolicy(config.env as Env)
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // Before everything that loads something, but after the charset, which
        // browsers only look for at the very start.
        const charset = '<meta charset="UTF-8" />'
        if (!html.includes(charset)) throw new Error('index.html: no charset to put the CSP after')
        return html.replace(
          charset,
          `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        )
      },
    },
  }
}
