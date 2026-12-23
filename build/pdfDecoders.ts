import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Plugin } from 'vite'

/**
 * pdf.js decodes two picture formats that scanners use (JBIG2 and JPEG 2000)
 * with files it loads by name, so they are served as they are, under `pdf/`.
 * Without them such a scan is a blank page.
 */
const FILES = ['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js']

const read = (name: string) =>
  readFileSync(createRequire(import.meta.url).resolve(`pdfjs-dist/wasm/${name}`))

export function pdfDecodersPlugin(): Plugin {
  let wanted = false
  return {
    name: 'tollab:pdf-decoders',
    configResolved({ env }) {
      wanted = Boolean(env.VITE_ASSISTANT_URL)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = FILES.find((file) => req.url?.split('?')[0]?.endsWith(`/pdf/${file}`))
        if (!name) return next()
        res.setHeader('Content-Type', 'text/javascript')
        res.end(read(name))
      })
    },
    generateBundle() {
      if (!wanted) return
      for (const name of FILES) {
        this.emitFile({ type: 'asset', fileName: `pdf/${name}`, source: read(name) })
      }
    },
  }
}
