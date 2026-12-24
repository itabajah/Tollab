import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

/** Asks the real agent, so it is no part of `pnpm test`. See `assistant.eval.ts`. */
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  test: {
    globals: true,
    root: fileURLToPath(new URL('.', import.meta.url)),
    include: ['*.eval.ts'],
    testTimeout: 200_000,
    maxConcurrency: 8,
  },
})
