import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4174'
const executablePath =
  process.env.CHROMIUM_PATH ||
  (existsSync('/usr/bin/chromium')
    ? '/usr/bin/chromium'
    : existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
      ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
      : undefined)

export default defineConfig({
  testDir: './tests',
  testMatch: ['journey.spec.ts', 'upgrade.spec.ts', 'plaza.spec.ts'],
  timeout: 45_000,
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: { executablePath, args: ['--enable-unsafe-swiftshader'] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 900 } } },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4174 --strictPort --bypass-lock',
    url: baseURL,
    // Ignore any live Firebase configuration in the local .env.
    env: {
      VITE_FIREBASE_API_KEY: 'demo-e2e',
      VITE_FIREBASE_AUTH_DOMAIN: '127.0.0.1',
      VITE_FIREBASE_PROJECT_ID: 'demo-giftloop-e2e',
      VITE_FIREBASE_APP_ID: '1:123456789:web:0000000000000000',
      VITE_FIREBASE_USE_EMULATOR: 'true',
    },
  },
})
