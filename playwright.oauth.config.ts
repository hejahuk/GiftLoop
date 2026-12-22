import { defineConfig } from '@playwright/test'
import web from './playwright.config'

const baseURL = 'http://127.0.0.1:4185'
export default defineConfig({
  testDir: './tests',
  testMatch: 'oauth.spec.ts',
  outputDir: 'node_modules/.cache/playwright-oauth',
  use: { ...web.use, baseURL, viewport: { width: 390, height: 844 } },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4185 --strictPort --bypass-lock',
    url: baseURL,
    env: {
      VITE_SUPABASE_URL: 'https://mock.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    },
  },
})
