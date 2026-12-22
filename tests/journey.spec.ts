import { expect, test, type Page } from '@playwright/test'

const photo = 'public/images/mug.jpg'
const toy = 'Wooden train set'
const phone = 'Blue phone'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const navigate = (page: Page, name: string) =>
  page.getByRole('navigation').getByText(name, { exact: true }).click()
const gallery = (page: Page) => page.locator('input[type=file]:not([capture]):not([multiple])')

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

async function switchDemoUser(page: Page, name: string) {
  await navigate(page, 'Profile')
  await button(page, 'Switch demo user').click()
  await page.getByRole('dialog').getByText(name, { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'My Items' })).toBeVisible()
}

test('exact-only interest can be declined and reopened from Explore with fresh approvals', async ({
  page,
}) => {
  const offered = 'Monstera Plant'
  const target = 'Wireless Headphones'
  const request = page.getByRole('article').filter({ hasText: offered })
  await page.goto('/')
  await button(page, 'Options for ' + offered).click()
  await button(page, 'Edit item').click()
  await button(page, 'Remove Desk lamp').click()
  await button(page, 'Remove Coffee maker').click()
  await button(page, 'Choose exact items').click()
  await expect(button(page, 'Want ' + offered)).toHaveCount(0)
  await button(page, 'Want ' + target).click()
  await fitsScreen(page)
  await button(page, 'Save changes').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Alice wants a bottle, keyboard or book. She still sees Min's plant offer.
  await switchDemoUser(page, 'Alice Chen')
  await button(page, 'Notifications').click()
  await expect(page.getByRole('dialog')).toContainText(/Min.*is interested in/i)
  await button(page, 'Close').click()
  await navigate(page, 'Matches')
  await expect(request).toContainText('is interested in')
  await request.getByRole('button').click()
  await button(page, 'Decline').click()
  await button(page, 'Decline match').click()
  await expect(request).toHaveCount(0)

  await switchDemoUser(page, 'Min Khant')
  await navigate(page, 'Explore')
  await expect(button(page, 'View ' + offered)).toHaveCount(0)
  await expect(button(page, 'View Vinyl Record Player')).toHaveCount(0)
  await expect(button(page, 'View JBL Portable Speaker')).toBeVisible()
  await page.getByPlaceholder('Search items').fill('wireless')
  await expect(button(page, 'View JBL Portable Speaker')).toHaveCount(0)
  await fitsScreen(page)
  await button(page, 'View ' + target).click()
  await expect(page.getByRole('dialog', { name: 'Listing details' })).toContainText('Alice Chen')
  await button(page, 'Offer ' + offered).click()
  await button(page, 'Request again').click()
  await expect(request).toHaveCount(1)
  await request.getByRole('button').click()
  await button(page, 'Accept swap').click()
  await expect(button(page, 'Accepted')).toBeDisabled()
  await button(page, 'Close').click()

  await switchDemoUser(page, 'Alice Chen')
  await navigate(page, 'Matches')
  await request.getByRole('button').click()
  await button(page, 'Accept swap').click()
  await expect(page.getByRole('dialog', { name: 'Swap confirmed' })).toBeVisible()
  await button(page, 'Close').click()
  await navigate(page, 'Explore')
  await expect(button(page, 'View ' + offered)).toHaveCount(0)
})

test('an Explore request targets one listing among several in the same category', async ({ page }) => {
  const fern = 'Boston fern'
  await page.goto('/')
  await listItem(page, fern, 'Plant', ['Toy'])
  await switchDemoUser(page, 'Alice Chen')
  await navigate(page, 'Explore')
  await expect(button(page, 'View Monstera Plant')).toBeVisible()
  await button(page, 'View ' + fern).click()
  await button(page, 'Offer Wireless Headphones').click()
  await button(page, 'Send request').click()
  await expect(page.getByRole('heading', { name: 'Matches', exact: true })).toBeVisible()
  await switchDemoUser(page, 'Min Khant')
  await navigate(page, 'Matches')
  await expect(page.getByRole('article').filter({ hasText: fern })).toContainText('is interested in')
  await expect(page.getByText('Monstera Plant', { exact: true })).toHaveCount(0)
})

test('Explore can start a new offer with multiple exact items and a category', async ({ page }) => {
  await page.goto('/#explore')
  await button(page, 'Same city').click()
  await expect(button(page, 'View Red Running Shoes')).toHaveCount(0)
  await page.getByLabel('Filter by category').selectOption('Guitar')
  await expect(page.getByRole('article')).toHaveCount(1)
  await button(page, 'View Acoustic Guitar').click()
  await button(page, 'List a new item to offer').click()
  await expect(button(page, 'Remove exact item Acoustic Guitar')).toBeVisible()
  await gallery(page).setInputFiles(photo)
  await expect(page.getByRole('img', { name: 'Photo preview' })).toBeVisible()
  await page.getByLabel('Item name').fill('Blue teacup')
  const editor = page.getByRole('dialog')
  await editor.getByLabel('Category').selectOption('Mug')
  await editor.getByLabel('Condition').selectOption('Good')
  await editor.getByLabel('Wanted items').selectOption('Toy')
  await button(page, 'Choose exact items').click()
  await editor.getByPlaceholder('Search items').fill('skateboard')
  await button(page, 'Want Street Skateboard').click()
  await fitsScreen(page)
  await button(page, 'List item').click()
  const card = page.getByRole('article').filter({ hasText: 'Blue teacup' })
  await expect(card).toContainText('Street Skateboard')
  await expect(card).toContainText('Acoustic Guitar')
  await expect(card).toContainText('Toy')
  await navigate(page, 'Matches')
  await expect(card).toHaveCount(2)
  await switchDemoUser(page, 'Mia Park')
  await navigate(page, 'Matches')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Min is interested in your Acoustic Guitar')
})

test('Eco Garden grows on completion and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await switchDemoUser(page, 'Mia Park')
  await navigate(page, 'Profile')
  const garden = page.getByRole('region', { name: 'Eco Garden' })
  await expect(garden.getByRole('progressbar')).toHaveAttribute('value', '0')
  await navigate(page, 'Matches')
  await page.getByRole('button', { name: /^In progress/ }).click()
  await page.getByText('City Bike', { exact: true }).click()
  await button(page, 'Mark as completed').click()
  await button(page, 'Complete swap').click()
  await navigate(page, 'Profile')
  await expect(garden.getByRole('img', { name: 'A tiny sprout' })).toBeVisible()
  await expect(garden.getByRole('progressbar')).toHaveAttribute('value', '1')
  expect(await garden.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0)
  await fitsScreen(page)
})

test('Loop Finder opens a group chat and reserves three items only after everyone accepts', async ({
  page,
}) => {
  await page.goto('/#matches')
  const invitation = page.getByRole('article').filter({ hasText: 'Three-way swap' })
  const finder = page.getByRole('button', { name: /Loop Finder/ })
  await expect(finder).toContainText('1 possible')
  await button(page, 'Same city').click()
  await expect(finder).not.toContainText('1 possible')
  await button(page, 'Same city').click()
  await finder.click()
  const modal = page.getByRole('dialog')
  for (const name of ['JBL Portable Speaker', 'Instax Mini 11', 'Street Skateboard'])
    await expect(modal).toContainText(name)
  await fitsScreen(page)
  await button(page, 'Accept & invite both').click()
  await expect(modal).toContainText('1 of 3 accepted')
  await button(page, 'Group chat').click()
  await page.getByPlaceholder('Write a message…').fill('Can we meet at the bookshop?')
  await button(page, 'Send message').click()
  await switchDemoUser(page, 'Sam Rivera')
  await navigate(page, 'Matches')
  await expect(invitation).toContainText('Min invited you')
  await invitation.getByRole('button').click()
  await button(page, 'Group chat').click()
  await expect(page.getByRole('log')).toContainText('Min Khant')
  await expect(page.getByRole('log')).toContainText('bookshop')
  await button(page, 'View swap').click()
  await button(page, 'Accept loop').click()
  await expect(modal).toContainText('2 of 3 accepted')
  await button(page, 'Close').click()
  await switchDemoUser(page, 'Alice Chen')
  await navigate(page, 'Matches')
  await invitation.getByRole('button').click()
  await button(page, 'Accept loop').click()
  await expect(modal).toHaveAccessibleName('Loop confirmed')
  await button(page, 'Mark as completed').click()
  await button(page, 'Complete swap').click()
  await expect(page.getByText('Street Skateboard', { exact: true })).toBeVisible()
})

test('Swap Room replaces the offer and clears approval from the previous pair', async ({ page }) => {
  await page.goto('/#matches')
  await page.getByText('Wireless Headphones', { exact: true }).click()
  const room = page.getByRole('dialog', { name: 'Swap Room' })
  await expect(room).toContainText('Alice has accepted')
  await button(page, 'Change offer').click()
  await button(page, 'Offer Monstera Plant').click()
  await expect(page.getByRole('dialog')).toContainText('Both of you will need to approve')
  await button(page, 'Send new offer').click()
  await expect(room).toContainText('Monstera Plant')
  await expect(room).toContainText('Both of you need to accept')
  await expect(room.getByText('Reviewing')).toHaveCount(2)
  await button(page, 'Accept swap').click()
  await expect(button(page, 'Accepted')).toBeDisabled()
  await button(page, 'Close').click()
  await switchDemoUser(page, 'Alice Chen')
  await navigate(page, 'Matches')
  await page.getByText('Monstera Plant', { exact: true }).click()
  await expect(room).toContainText('Min has accepted')
  await button(page, 'Accept swap').click()
  await expect(page.getByRole('dialog', { name: 'Swap confirmed' })).toBeVisible()
  await fitsScreen(page)
})

test('page and dialog transitions are brief, run once and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#matches')
  await page.getByRole('button', { name: /Loop Finder/ }).click()
  for (const view of [page.getByRole('main'), page.getByRole('dialog')]) {
    await expect(view).toHaveCSS('animation-name', 'arrive')
    await expect(view).toHaveCSS('animation-iteration-count', '1')
    expect(
      await view.evaluate((el) => parseFloat(getComputedStyle(el).animationDuration)),
    ).toBeLessThan(0.2)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByRole('main')).toHaveCSS('animation-name', 'none')
  await expect(page.getByRole('dialog')).toHaveCSS('animation-name', 'none')
  expect(
    await page.getByRole('dialog').evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0)
})

test('page and dialog navigation leaves only one active page and preserves Back', async ({ page }) => {
  await page.goto('/')
  const warnings: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('same key')) warnings.push(message.text())
  })
  await navigate(page, 'Explore')
  await button(page, 'View Acoustic Guitar').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)
  expect(warnings).toEqual([])
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'My Items' })).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)
})

test('the interactive gift loads on demand and yields to reduced motion', async ({ page }) => {
  await page.goto('/')
  const poster = page.locator('.match-gift img')
  await expect(poster).toBeVisible()
  await expect(page.locator('.match-gift canvas')).toHaveCount(0)
  const play = button(page, 'Play gift animation')
  if (await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) {
    await play.click()
    await expect(play).toHaveAttribute('data-ready', 'true', { timeout: 12000 })
    await expect(page.locator('.match-gift canvas')).toBeVisible()
    await expect(poster).toBeHidden()
    await fitsScreen(page)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(play).toHaveCount(0)
  await expect(page.locator('.match-gift canvas')).toHaveCount(0)
  await expect(poster).toBeVisible()
  await button(page, 'View matches').click()
  await expect(page.getByRole('heading', { name: 'Matches', exact: true })).toBeVisible()
})

test('swipes skip, save privately and open a real offer for review', async ({ page }) => {
  await page.goto('/#explore')
  await button(page, 'Swipe').click()
  const swipe = async (dx: number, dy: number) => {
    const box = (await page.locator('.deck-front').boundingBox())!
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 5 })
    await page.mouse.up()
  }
  await swipe(0, -90)
  await expect(page.locator('.deck-front')).toContainText('Red Running Shoes')
  await swipe(-110, 0)
  await swipe(110, 0)
  await expect(page.getByRole('dialog', { name: 'Listing details' })).toBeVisible()
  await button(page, 'Close').click()
  await page.getByRole('button', { name: /^Saved/ }).click()
  await expect(button(page, 'View Acoustic Guitar')).toBeVisible()
  await button(page, 'Unsave Acoustic Guitar').click()
  await expect(page.getByText('Your wishlist is empty')).toBeVisible()
  await fitsScreen(page)
})

test('dragging a heart saves that card to the floating tray', async ({ page }) => {
  await page.goto('/#explore')
  const heart = button(page, 'Save Acoustic Guitar')
  await heart.waitFor()
  const box = (await heart.boundingBox())!
  await page.mouse.move(box.x + 20, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x - 28, box.y + 46)
  const tray = button(page, 'Open wishlist')
  await expect(tray).toBeVisible()
  const dest = (await tray.boundingBox())!
  await page.mouse.move(dest.x + dest.width / 2, dest.y + dest.height / 2, { steps: 9 })
  await page.mouse.up()
  await expect(tray).toContainText('1')
  await tray.click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(button(page, 'Unsave Acoustic Guitar')).toBeVisible()
})

test('coarse map groups listings and respects nearby filters', async ({ page }) => {
  await page.goto('/#explore')
  await button(page, 'Map').click()
  const oak = button(page, 'See items in Oakland')
  await oak.click()
  await expect(page.locator('.area-list')).toContainText('Red Running Shoes')
  await expect(page.locator('.area-list')).not.toContainText('Acoustic Guitar')
  await button(page, 'Same city').click()
  await expect(oak).toHaveCount(0)
  await page.locator('.area-list').getByText('Acoustic Guitar').click()
  await expect(page.getByRole('dialog', { name: 'Listing details' })).toBeVisible()
  await fitsScreen(page)
})

test('an item can be turned through ordered photo angles', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Add item').click()
  await gallery(page).setInputFiles(photo)
  await expect(page.getByRole('img', { name: 'Photo preview' })).toBeVisible()
  await page.getByText('3D item viewer', { exact: false }).click()
  await page
    .locator('input[multiple]')
    .setInputFiles(['public/images/shoes.jpg', 'public/images/guitar.jpg'])
  await button(page, 'Remove angle 3').waitFor()
  await page.getByLabel('Item name').fill('Spin sample')
  await page.getByLabel('Category').selectOption({ label: 'Toy' })
  await page.getByLabel('Condition').selectOption({ label: 'Good' })
  await page.getByLabel('Wanted items').selectOption({ label: 'Phone' })
  await button(page, 'List item').click()
  await page.getByRole('heading', { name: 'Spin sample' }).click()
  await button(page, 'Previous angle').click()
  await expect(page.locator('.angle-controls')).toContainText('3 / 3')
  await button(page, 'Next angle').click()
  await expect(page.locator('.angle-controls')).toContainText('1 / 3')
  await fitsScreen(page)
})
