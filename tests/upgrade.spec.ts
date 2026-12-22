import { expect, test } from '@playwright/test'
test('shell handles focus, offline recovery and narrow screens', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Items' })).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()
  for (const width of [320, 440, 768, 900, 1366]) {
    await page.setViewportSize({ width, height: 956 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.context().setOffline(true)
  await expect(page.getByText(/You're offline/)).toBeVisible()
  await page.context().setOffline(false)
  await expect(page.getByText(/You're offline/)).toHaveCount(0)
  expect(errors).toEqual([])
})
