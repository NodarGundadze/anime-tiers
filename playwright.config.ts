import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './tests',
  preserveOutput: 'failures-only',
  fullyParallel: true,
  workers: 3,
  timeout: 30000,
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
  },
  reporter: 'list',
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --strictPort',
    url: baseURL,
  },
})
