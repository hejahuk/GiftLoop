import { defineConfig } from '@playwright/test'
import web from './playwright.config'

// Explicitly opt in to a configured server. No saved traces with guest sessions.
export default defineConfig({
  testDir: './tests',
  testMatch: 'live-room.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 180000,
  expect: { timeout: 18000 },
  outputDir: 'node_modules/.cache/playwright-rooms',
  preserveOutput: 'never',
  use: {
    baseURL: process.env.GIFTLOOP_ROOM_URL || 'http://127.0.0.1:4191/',
    launchOptions: web.use?.launchOptions,
    actionTimeout: 18000,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
})
