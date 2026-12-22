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

test('two users match on the third choice, chat and confirm an exchange', async ({
  page: min,
  context,
}) => {
  // Tabs share the demo database but each gets an independent session.
  const alice = await context.newPage()
  await min.goto('/')
  await listItem(min, toy, 'Toy', ['Mug', 'Backpack', 'Phone'])
  await navigate(min, 'Matches')
  await expect(min.getByText(toy, { exact: true })).toHaveCount(0)

  await alice.goto('/')
  await navigate(alice, 'Profile')
  await button(alice, 'Switch demo user').click()
  await alice.getByText('Alice Chen', { exact: true }).click()
  await navigate(alice, 'My Items')
  await listItem(alice, phone, 'Phone', ['Toy'])
  await navigate(alice, 'Matches')

  // Min is still on the matches screen. No refresh should be necessary.
  await min.getByText(phone, { exact: true }).click()
  await alice.getByText(toy, { exact: true }).click()
  for (const tab of [min, alice]) {
    await fitsScreen(tab)
    await button(tab, 'Message').click()
    await expect(tab.getByPlaceholder('Write a message…')).toBeVisible()
  }

  const message = 'Can we meet at the library on Saturday?'
  await min.getByPlaceholder('Write a message…').fill(message)
  await button(min, 'Send message').click()
  await expect(alice.getByText(message, { exact: true })).toBeVisible()
  await gallery(alice).setInputFiles(photo)
  await button(alice, 'Send message').click()
  await expect(min.getByRole('log').getByRole('img', { name: 'Shared photo' })).toBeVisible()
  await fitsScreen(min)

  await button(min, 'View swap').click()
  await button(min, 'Accept swap').click()
  await expect(button(min, 'Accepted')).toBeDisabled()
  await expect(button(min, 'Mark as completed')).toHaveCount(0)
  await button(alice, 'View swap').click()
  await expect(alice.getByText(/Min has accepted/)).toBeVisible()
  await button(alice, 'Accept swap').click()
  for (const tab of [min, alice]) {
    await expect(tab.getByRole('dialog', { name: 'Swap confirmed' })).toBeVisible()
    await button(tab, 'Close').click()
  }

  await button(alice, 'Arrange a meetup').click()
  await alice.getByLabel('Public meeting place').fill('Library entrance')
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  await alice.getByLabel('Date and time').fill(nextWeek + 'T11:00')
  await button(alice, 'Send proposal').click()
  await expect(min.getByRole('log')).toContainText('Library entrance')
  await button(min, 'View swap').click()
  await button(min, 'Mark as completed').click()
  await button(min, 'Complete swap').click()
  await expect(alice.getByText(/Chat closed/)).toBeVisible()

  for (const [page, title] of [
    [min, toy],
    [alice, phone],
  ] as const) {
    await page.goto('/')
    await expect(button(page, 'Add item')).toBeVisible()
    await expect(page.getByText(title, { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: /^Swapped/ }).click()
    await expect(page.getByText(title, { exact: true })).toBeVisible()
  }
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

test('opens directly on My Items and persists edits and deletion', async ({ page }) => {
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
  await page.reload()
  await button(page, 'Options for ' + edited).click()
  await page.getByText('Delete item', { exact: true }).click()
  await button(page, 'Delete item').click()
  await expect(button(page, 'Options for ' + edited)).toHaveCount(0)
  await page.reload()
  await expect(button(page, 'Add item')).toBeVisible()
  await expect(page.getByText(edited, { exact: true })).toHaveCount(0)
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

test('profile changes and notification settings survive a reload', async ({ page }) => {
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
  await page.reload()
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
