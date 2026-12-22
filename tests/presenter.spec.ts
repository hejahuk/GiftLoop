import { expect, test, type Page } from '@playwright/test'
import { demoProfiles } from '../src/data/presenters'

// Real, shared Supabase state. Never run implicitly in the offline browser suite.
const presenterCode = process.env.GIFTLOOP_PRESENTER_CODE?.trim()
test.skip(!presenterCode, 'Set GIFTLOOP_PRESENTER_CODE to opt in to the shared demo reset.')

type Person = (typeof demoProfiles)[number]
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const navigate = (page: Page, name: string) =>
  page.getByRole('navigation').getByText(name, { exact: true }).click()
const first = (person: Person) => person.name.split(' ')[0]

async function choose(page: Page, person: Person, initial = false) {
  if (!initial) {
    await navigate(page, 'Profile')
    await button(page, 'Switch Demo User').click()
  }
  await button(page, 'Continue as ' + first(person)).click()
  await expect(page.getByText('Demo Mode · ' + first(person), { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'My Items' })).toBeVisible()
}

async function reset(page: Page, mode: 'Fresh Start' | 'Ready to Swap', origin: string) {
  await navigate(page, 'Profile')
  await button(page, 'Reset Demo').click()
  const dialog = page.getByRole('dialog', { name: 'Reset Demo' })
  await dialog.getByRole('radio', { name: mode }).check()
  const submit = dialog.getByRole('button', { name: 'Reset demo accounts' })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Confirm reset').check()
  expect(new URL(page.url()).origin).toBe(origin)
  await dialog.getByLabel('Presenter code').fill(presenterCode!)
  await submit.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'My Items' })).toBeVisible()
  if (mode === 'Fresh Start') {
    await expect(page.getByRole('heading', { name: 'List your first item' })).toBeVisible()
    await navigate(page, 'Explore')
    await expect(page.getByRole('heading', { name: 'No other listings yet' })).toBeVisible()
    await navigate(page, 'Chats')
    await expect(page.getByRole('heading', { name: 'No chats yet' })).toBeVisible()
    await navigate(page, 'My Items')
  }
}

async function list(page: Page, person: Person) {
  await button(page, 'Add item').click()
  const editor = page.getByRole('dialog', { name: 'Add item' })
  await expect(editor.getByLabel('Item name')).toHaveValue(person.title)
  await expect(editor.getByLabel('Description')).toHaveValue(person.description)
  await expect(editor.getByLabel('Category')).toHaveValue(person.category)
  await expect(editor.getByLabel('Condition')).toHaveValue(person.condition)
  for (const want of person.wants) await expect(button(page, 'Remove ' + want)).toBeVisible()
  await button(page, 'List item').click()
  await expect(button(page, 'Options for ' + person.title)).toBeVisible()
}

async function openSwap(page: Page, mine: Person, partner: Person, arranged = false) {
  await navigate(page, 'Matches')
  if (arranged) await page.getByRole('button', { name: /^Arranged/ }).click()
  const card = page.getByRole('article')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText(partner.name)
  await expect(card).toContainText(mine.title)
  await expect(card).toContainText(partner.title)
  await card.getByRole('button').click()
  await expect(
    page.getByRole('dialog', { name: arranged ? 'Swap arranged' : 'Swap Room' }),
  ).toBeVisible()
}

async function chat(page: Page, message: string) {
  await page.getByPlaceholder('Write a message…').fill(message)
  await button(page, 'Send message').click()
  await expect(page.getByRole('log')).toContainText(message)
}

async function exchange(page: Page, left: Person, right: Person) {
  await list(page, left)
  await navigate(page, 'Matches')
  await expect(page.getByRole('heading', { name: 'No new matches yet' })).toBeVisible()
  await choose(page, right)
  await list(page, right)
  await openSwap(page, right, left)
  const offer = 'Hi ' + first(left) + ', can we meet at the library?'
  const answer = 'Yes, see you there, ' + first(right) + '!'
  await button(page, 'Message').click()
  await chat(page, offer)

  await choose(page, left)
  await openSwap(page, left, right)
  await button(page, 'Message').click()
  await expect(page.getByRole('log')).toContainText(offer)
  await chat(page, answer)
  await button(page, 'View swap').click()
  await button(page, 'Accept swap').click()
  await expect(button(page, 'Accepted')).toBeDisabled()
  await button(page, 'Close').click()

  await choose(page, right)
  await openSwap(page, right, left)
  await expect(page.getByRole('dialog')).toContainText(first(left) + ' has accepted')
  await button(page, 'Message').click()
  await expect(page.getByRole('log')).toContainText(answer)
  await button(page, 'View swap').click()
  await button(page, 'Accept swap').click()
  await expect(page.getByRole('dialog', { name: 'Swap arranged' })).toBeVisible()
  await button(page, 'Close').click()
}

test('four Supabase demo accounts can arrange independent swaps and reset for another recording', async ({
  page,
  baseURL,
}) => {
  const target = new URL(baseURL!)
  if (target.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
    throw new Error('Use HTTPS or localhost for the presenter test.')
  const [emma, alex, priya, daniel] = demoProfiles
  await page.goto(target.href)
  await page.getByText('Try sample profiles', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Try GiftLoop — No sign-up needed' })).toBeVisible()
  for (const person of demoProfiles)
    await expect(button(page, 'Continue as ' + first(person))).toContainText(person.title)
  await choose(page, emma, true)
  await reset(page, 'Fresh Start', target.origin)
  await test.step('Emma and Alex chat and arrange the first swap', () => exchange(page, emma, alex))
  await choose(page, priya)
  await test.step('Priya and Daniel independently arrange the second swap', () =>
    exchange(page, priya, daniel))

  await test.step('Both arrangements persist in separate chats', async () => {
    for (const [mine, partner] of [
      [daniel, priya],
      [emma, alex],
    ]) {
      if (mine !== daniel) await choose(page, mine)
      await openSwap(page, mine, partner, true)
      await button(page, 'Message').click()
      const log = page.getByRole('log')
      await expect(log).toContainText(first(mine))
      await expect(log).toContainText(first(partner))
      await expect(log.locator('time')).toHaveCount(2)
    }
  })

  await reset(page, 'Fresh Start', target.origin)
  await reset(page, 'Ready to Swap', target.origin)
  for (const [mine, partner] of [
    [emma, alex],
    [priya, daniel],
  ]) {
    if (mine !== emma) await choose(page, mine)
    await openSwap(page, mine, partner)
    await expect(button(page, 'Accept swap')).toBeEnabled()
    await expect(page.getByRole('dialog')).toContainText('Both of you need to accept')
    await button(page, 'Message').click()
    await expect(page.getByRole('log')).toContainText('Send a message to ' + first(partner))
  }
})
