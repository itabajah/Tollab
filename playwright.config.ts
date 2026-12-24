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
      testIgnore: 'cloud.spec.ts',
    },
    {
      // Signing in is only in a build that has Firebase settings. These are made up.
      name: 'cloud',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4175' },
      testMatch: 'cloud.spec.ts',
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
      command:
        'pnpm exec vite build --outDir node_modules/.cache/dist-cloud --emptyOutDir --bypass-lock && pnpm exec vite preview --outDir node_modules/.cache/dist-cloud --port 4175 --strictPort --bypass-lock',
      env: {
        VITE_FIREBASE_API_KEY: 'made-up',
        VITE_FIREBASE_AUTH_DOMAIN: 'tollab-test.firebaseapp.com',
        VITE_FIREBASE_DATABASE_URL: 'https://tollab-test-default-rtdb.firebaseio.com',
        VITE_FIREBASE_PROJECT_ID: 'tollab-test',
      },
      url: 'http://localhost:4175',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
})
