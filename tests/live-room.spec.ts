import { test, expect, type Page } from '@playwright/test'

test('three independent guests can reconnect, match and finish a private round', async ({
  browser,
  baseURL,
}) => {
  const target = new URL(baseURL!)
  if (target.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(target.hostname))
    throw new Error('Use HTTPS or localhost.')
  const pages = await Promise.all(
    [1366, 440, 390].map((width) =>
      browser.newPage({
        viewport: { width, height: 915 },
        hasTouch: width < 500,
        isMobile: width < 500,
      }),
    ),
  )
  const errors: string[] = []
  const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
  for (const p of pages) {
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('dialog', (d) => d.accept())
    p.setDefaultTimeout(18000)
  }
  const [host, second, third] = pages
  const names = ['Oak', 'Pine', 'Cedar'],
    gifts = ['Mug', 'Novel', 'Lamp']
  try {
    await host.goto(new URL('#live', target).href)
    await host.getByLabel('Room name').fill('Private rehearsal')
    await host.getByLabel('Your display name').fill(names[0])
    await button(host, 'Create room').click()
    await expect(host.locator('.invite strong')).toBeVisible()
    const invite = host.url()
    expect(invite).toMatch(/#live\/[A-F0-9]{8}$/)
    await Promise.all(
      pages.slice(1).map(async (p, i) => {
        await p.goto(invite)
        await p.getByLabel('Your display name').fill(names[i + 1])
        await button(p, 'Join room').click()
        await expect(p.getByText('Private rehearsal')).toBeVisible()
      }),
    )
    await expect(host.getByText(/3\/100 people/)).toBeVisible()
    await second.reload()
    await expect(second.getByText('Pine (you)', { exact: true }).last()).toBeVisible()
    await Promise.all(
      pages.map(async (p) => {
        await expect(p.locator('.village')).toHaveCount(0)
        await button(p, 'Play').click()
        await expect(p.locator('.village')).toHaveAttribute('data-ready', 'true', { timeout: 25000 })
      }),
    )
    const pin = second.locator('.mini-pin[data-name="Oak"]')
    const x = Number(await pin.getAttribute('data-x'))
    await host.locator('.village canvas').focus()
    await host.keyboard.down('a')
    await host.waitForTimeout(660)
    await host.keyboard.up('a')
    await expect.poll(async () => Number(await pin.getAttribute('data-x'))).toBeLessThan(x - 0.4)
    await Promise.all(pages.map((p) => button(p, 'Back to room').click()))
    for (const [index, p] of pages.entries()) {
      await p.getByLabel('What are you bringing?').fill(gifts[index])
      await p.getByLabel('Gift details').fill('Private sample with a small scratch')
      await p.getByRole('combobox', { name: /^Condition/ }).selectOption('Good')
      if (index === 0) {
        await p.getByRole('combobox', { name: /^Category/ }).selectOption('Mug')
        await p.getByLabel('Choose photo from gallery').setInputFiles('public/images/mug.jpg')
        await expect(p.getByRole('img', { name: 'Photo preview' })).toBeVisible()
      }
      await button(p, 'Add gift').click()
      await expect(p.getByText('Your gift', { exact: true })).toBeVisible()
      await Promise.all(
        pages
          .filter((other) => other !== p)
          .map((other) =>
            expect(
              other
                .locator('section.live-panel .room-row')
                .getByText(gifts[index], { exact: true })
                .first(),
            ).toBeVisible(),
          ),
      )
    }
    await button(second, 'Play').click()
    await expect(second.locator('.village')).toHaveAttribute('data-ready', 'true', { timeout: 20000 })
    await button(second, 'People and gifts, 3 in room').click()
    await second.locator('.stand-list button').filter({ hasText: 'Oak' }).click()
    const details = second.locator('.village-inspect')
    await expect(details).toContainText('Private sample with a small scratch')
    await expect(details).toContainText('Good')
    await expect(details.locator('img')).toHaveAttribute('src', /^data:image\/jpeg/)
    await button(second, 'Close gift').click()
    await button(second, 'Map').click()
    await expect(button(second, 'Walk')).toBeVisible()
    await button(second, 'Walk').click()
    await button(second, 'Back to room').click()
    for (const [i, p] of pages.entries()) {
      const gift = gifts[(i + 1) % 3]
      const row = p.locator('.picks button').filter({ hasText: gift })
      await row.click()
      await expect(row).toHaveAttribute('aria-pressed', 'true')
      await Promise.all(
        pages.map((page) =>
          expect(page.locator('.stand-list button').filter({ hasText: names[i] })).toHaveCount(1),
        ),
      )
      // Wait until all players have seen the new plan before the next edit.
      await Promise.all(
        pages.map(async (page) => {
          await page.locator('.stand-list button').filter({ hasText: names[i] }).click()
          await expect(page.locator('.stand-details')).toContainText('Wants ' + gift)
        }),
      )
    }
    await Promise.all(
      pages.map(async (p) => {
        await expect(p.locator('.theatre')).toHaveCount(0)
        await expect(p.getByText('3 of 3 matched')).toBeVisible()
        expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        await button(p, 'Confirm swap').click()
      }),
    )
    await expect(button(host, 'Start exchange')).toBeEnabled()
    await button(host, 'Start exchange').click()
    await Promise.all(pages.map((p) => expect(p.locator('.transfer')).toBeVisible()))
    await Promise.all(
      pages.map(async (p, i) => {
        await expect(p.locator('.transfer')).toContainText('Your incoming gift')
        await expect(p.locator('.transfer strong')).toHaveText(gifts[(i + 1) % 3])
        await expect(p.getByText(/Exchange results/)).toBeVisible()
      }),
    )
    expect(errors).toEqual([])
    await button(host, 'New round').click()
    await Promise.all(pages.map((p) => expect(button(p, 'Add gift')).toBeVisible()))
  } finally {
    if (await button(host, 'Close room').isVisible()) {
      await button(host, 'Close room').click()
      await expect(button(host, 'Create room')).toBeVisible()
    }
    await Promise.all(pages.map((p) => p.context().close()))
  }
})
