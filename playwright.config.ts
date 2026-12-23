import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: 'assistant.spec.ts',
    },
    {
      // The assistant is only in a build that has its address.
      name: 'assistant',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4174' },
      testMatch: 'assistant.spec.ts',
    },
  ],
  webServer: [
    {
      command: 'pnpm preview',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      // Runs beside the other one, with its own folder and port, hence `--bypass-lock`.
      command:
        'pnpm exec vite build --outDir node_modules/.cache/dist-assistant --emptyOutDir --bypass-lock && pnpm exec vite preview --outDir node_modules/.cache/dist-assistant --port 4174 --strictPort --bypass-lock',
      env: { VITE_ASSISTANT_URL: '/__assistant/agents/study_assistant' },
      url: 'http://localhost:4174',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
})
