import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:4175'
export default defineConfig({
  testDir: './tests',
  testMatch: 'cloud.integration.ts',
  timeout: 45000,
  outputDir: 'test-results/cloud',
  use: { baseURL, viewport: { width: 1440, height: 900 } },
  webServer: {
    command:
      'npx vite build --outDir .tmp/cloud-preview && npm run preview -- --host 127.0.0.1 --strictPort --port 4175 --outDir .tmp/cloud-preview',
    url: baseURL,
    env: { VITE_SUPABASE_URL: 'https://tierstest.supabase.co' },
  },
})
