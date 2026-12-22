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

test('private interests and blocking can be reversed', async ({ page }) => {
  await page.goto('/#profile')
  await page.getByText('Private exchange preferences').click()
  await page.getByLabel('Interests').fill('Guitar')
  await page.getByText('Save preferences').click()
  await expect(page.getByText('Preferences saved')).toBeVisible()
  await page.getByRole('navigation').getByText('Explore').click()
  await page.getByText('Acoustic Guitar', { exact: true }).first().click()
  await page.getByText('Report or block').click()
  await page.getByText('Block member').click()
  await expect(page.getByText('Acoustic Guitar')).toHaveCount(0)
  await page.getByRole('navigation').getByText('Profile').click()
  await page.getByText('Unblock Mia Park').click()
  await expect(page.getByText('Unblock Mia Park')).toHaveCount(0)
})
