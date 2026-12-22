import { defineConfig } from '@playwright/test'
import web from './playwright.config'

// This opt-in test resets the shared demo and leaves it in Ready to Swap.
// Target an already running GiftLoop instance. Do not inherit the offline test server.
export default defineConfig({
  testDir: './tests',
  testMatch: 'presenter.spec.ts',
  outputDir: 'node_modules/.cache/playwright-presenter',
  workers: 1,
  retries: 0,
  timeout: 360_000,
  expect: { timeout: 25_000 },
  reporter: 'list',
  preserveOutput: 'never',
  use: {
    baseURL: process.env.GIFTLOOP_DEMO_URL || 'http://127.0.0.1:5173/',
    browserName: 'chromium',
    launchOptions: web.use?.launchOptions,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    actionTimeout: 25_000,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
})
