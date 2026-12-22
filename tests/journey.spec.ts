import { expect, test, type Page } from '@playwright/test'

const photo = 'public/images/mug.jpg'
const toy = 'Wooden train set'
const phone = 'Blue phone'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const navigate = (page: Page, name: string) =>
  page.getByRole('navigation').getByText(name, { exact: true }).click()
const gallery = (page: Page) => page.locator('input[type=file]:not([capture])')

async function fitsScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
}

async function listItem(page: Page, name: string, category: string, wants: string[]) {
  await button(page, 'Add item').click()
  await expect(page.getByLabel('Use camera')).toHaveAttribute('capture', 'environment')
  await gallery(page).setInputFiles(photo)
  await expect(page.getByRole('img', { name: 'Photo preview' })).toBeVisible()
  await page.getByLabel('Item name').fill(name)
  await page.getByLabel('Category').selectOption({ label: category })
  await page.getByLabel('Condition').selectOption({ label: 'Good' })
  await page.getByLabel('Description').fill('Great condition with a few light scratches.')
  for (const label of wants) {
    await page.getByLabel('Wanted items').selectOption({ label })
  }
  await fitsScreen(page)
  await button(page, 'List item').click()
  await expect(button(page, 'Options for ' + name)).toBeVisible()
}

test('two demo users match on the third choice, chat and confirm an exchange', async ({ page }) => {
  const switchTo = async (name: string) => {
    await navigate(page, 'Profile')
    await button(page, 'Switch demo user').click()
    await page.getByRole('dialog').getByText(name, { exact: true }).click()
  }
  const match = async (name: string) => {
    await navigate(page, 'Matches')
    await page.getByText(name, { exact: true }).click()
  }
  await page.goto('/')
  await listItem(page, toy, 'Toy', ['Mug', 'Backpack', 'Phone'])
  await navigate(page, 'Matches')
  await expect(page.getByText(toy, { exact: true })).toHaveCount(0)
  await switchTo('Alice Chen')
  await listItem(page, phone, 'Phone', ['Toy'])
  await match(toy)
  await button(page, 'Message').click()
  const message = 'Meet at the library?'
  await page.getByPlaceholder('Write a message…').fill(message)
  await button(page, 'Send message').click()
  await switchTo('Min Khant')
  await match(phone)
  await button(page, 'Message').click()
  await expect(page.getByText(message, { exact: true })).toBeVisible()
  await gallery(page).setInputFiles(photo)
  await button(page, 'Send message').click()
  await button(page, 'View swap').click()
  await button(page, 'Accept swap').click()
  await expect(button(page, 'Accepted')).toBeDisabled()
  await button(page, 'Close').click()
  await switchTo('Alice Chen')
  await match(toy)
  await button(page, 'Accept swap').click()
  await expect(page.getByRole('dialog', { name: 'Swap confirmed' })).toBeVisible()
  await button(page, 'Message').click()
  await expect(page.getByRole('log').getByRole('img', { name: 'Shared photo' })).toBeVisible()
  await button(page, 'Arrange a meetup').click()
  await page.getByLabel('Public meeting place').fill('Library entrance')
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  await page.getByLabel('Date and time').fill(nextWeek + 'T11:00')
  await button(page, 'Send proposal').click()
  await expect(page.getByRole('log')).toContainText('Library entrance')
  await button(page, 'View swap').click()
  await button(page, 'Mark as completed').click()
  await button(page, 'Complete swap').click()

  await expect(page.getByText(phone, { exact: true })).toBeVisible()
  await switchTo('Min Khant')
  await page.getByRole('button', { name: /^Swapped/ }).click()
  await expect(page.getByText(toy, { exact: true })).toBeVisible()
})
test('declining removes the match and keeps the offered item active', async ({ page }) => {
  await page.goto('/')
  await navigate(page, 'Matches')
  await page.getByText('JBL Portable Speaker', { exact: true }).click()
  await button(page, 'Decline').click()
  await button(page, 'Decline match').click()
  await expect(page.getByText('JBL Portable Speaker', { exact: true })).toHaveCount(0)
  await navigate(page, 'My Items')
  await expect(button(page, 'Options for Instax Mini 11')).toBeVisible()
})

test('opens directly on My Items and resets edits and deletion on reload', async ({ page }) => {
  await page.goto('/')
  const name = 'Hardcover Book Set'
  const edited = 'Hardcover novels'
  await expect(button(page, 'Options for ' + name)).toBeVisible()
  await fitsScreen(page)
  await button(page, 'Options for ' + name).click()
  await page.getByText('Edit item', { exact: true }).click()
  await page.getByLabel('Item name').fill(edited)
  await button(page, 'Save changes').click()
  await expect(button(page, 'Options for ' + edited)).toBeVisible()
  await button(page, 'Options for ' + edited).click()
  await page.getByText('Delete item', { exact: true }).click()
  await button(page, 'Delete item').click()
  await expect(button(page, 'Options for ' + edited)).toHaveCount(0)
  await page.reload()
  await expect(button(page, 'Add item')).toBeVisible()
  await expect(button(page, 'Options for ' + name)).toBeVisible()
  expect(
    await page.evaluate(async () => [
      localStorage.length,
      sessionStorage.length,
      (await indexedDB.databases()).length,
    ]),
  ).toEqual([0, 0, 0])
})

test('rejects unreadable photos and an empty wish list', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Add item').click()
  await gallery(page).setInputFiles({
    name: 'broken.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('broken image'),
  })
  await expect(page.getByRole('alert')).toContainText('JPEG or PNG')
  await gallery(page).setInputFiles(photo)
  await expect(page.getByRole('img', { name: 'Photo preview' })).toBeVisible()
  await page.getByLabel('Item name').fill(toy)
  await page.getByLabel('Category').selectOption({ label: 'Toy' })
  await page.getByLabel('Condition').selectOption({ label: 'Good' })
  await page.getByLabel('Wanted items').selectOption({ label: 'Phone' })
  await button(page, 'Remove Phone').click()
  await button(page, 'List item').click()
  await expect(page.getByRole('alert')).toContainText('at least one wanted item')
  await button(page, 'Close').click()
  await expect(button(page, 'Options for ' + toy)).toHaveCount(0)
})

test('profile changes and notification settings reset with demo', async ({ page }) => {
  await page.goto('/')
  await navigate(page, 'Profile')
  await button(page, 'Edit profile').click()
  await page.getByLabel('Display name').fill('Min K.')
  await page.getByLabel('General location').fill('Mission District')
  await button(page, 'Save changes').click()
  await expect(page.getByText('Min K.', { exact: true })).toBeVisible()
  for (const name of ['Matches and swap updates', 'New messages']) {
    const toggle = page.getByRole('switch', { name })
    await toggle.click()
    await expect(toggle).not.toBeChecked()
  }
  await expect(page.getByText('Mission District', { exact: true })).toBeVisible()
  await button(page, 'Notifications').click()
  await expect(page.getByRole('dialog')).toContainText('No notifications yet')
  await button(page, 'Close').click()
  await button(page, 'Reset demo').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Reset demo' }).click()
  await navigate(page, 'Profile')
  await expect(page.getByText('Min Khant', { exact: true })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'New messages' })).toBeChecked()
})

test('filters by city and lets both users see a completed swap rating', async ({ page }) => {
  await page.goto('/')
  await navigate(page, 'Matches')
  await expect(page.getByText('JBL Portable Speaker')).toBeVisible()
  await button(page, 'Same city').click()
  await expect(page.getByText('JBL Portable Speaker')).toHaveCount(0)
  await page.getByText('Wireless Headphones', { exact: true }).click()
  await expect(button(page, 'Submit rating')).toHaveCount(0)
  await button(page, 'Close').click()
  await navigate(page, 'My Items')
  await page.getByRole('button', { name: /^Swapped/ }).click()
  await page.getByText('White Smartwatch', { exact: true }).click()
  await button(page, '4 stars').click()
  await button(page, 'Submit rating').click()
  await expect(page.getByText('4 out of 5 stars')).toBeVisible()
  await expect(button(page, 'Submit rating')).toHaveCount(0)
  await button(page, 'Close').click()
  await navigate(page, 'Profile')
  await button(page, 'Switch demo user').click()
  await page.getByText('Sam Rivera', { exact: true }).click()
  await navigate(page, 'Profile')
  await expect(page.getByText(/4\.0.*1 rating/)).toBeVisible()
})
