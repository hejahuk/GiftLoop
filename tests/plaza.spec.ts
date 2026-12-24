import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { marker } from '../src/plaza/screenMap'
import { test, expect } from '@playwright/test'

test('the Play camera keeps the runner visible when leaving the fountain', async ({ page }) => {
  await page.goto('/#items')
  await page.locator('.play-town').first().click()
  const village = page.locator('.village[data-ready=true]')
  await village.locator('canvas').focus()
  await page.keyboard.down('a')
  try {
    const visible = await village.evaluate(async (host) => {
      const pin = host.querySelector<HTMLElement>('.mini-pin.mine')!
      const label = host.querySelector<HTMLElement>('.walker-name')!
      while (Number(pin.dataset.x) > -5.6) {
        await new Promise(requestAnimationFrame)
        if (label.hidden || label.getBoundingClientRect().left < 0) return false
      }
      return Number(pin.dataset.x) <= -5.6
    })
    expect(visible).toBe(true)
  } finally {
    await page.keyboard.up('a')
  }
})

test('town surfaces load local colour, normal and roughness maps, with colour only on Low', async ({
  page,
}) => {
  await page.goto('/')
  const maps = await page.evaluate(async () => {
    const path = '/src/plaza/finishes.ts'
    const { townFinishes }: typeof import('../src/plaza/finishes') = await import(path)
    const result = []
    for (const quality of ['High', 'Low'] as const) {
      const town = townFinishes(quality, 'plaza')
      await town.ready
      const surfaces = [town.street, town.lawn, town.wood, town.cloth, town.roof]
      result.push(surfaces.map((m) => [!!m.map, !!m.normalMap, !!m.roughnessMap]))
      town.dispose()
    }
    return result
  })
  expect(maps).toEqual([Array(5).fill([true, true, true]), Array(5).fill([true, false, false])])
})

test('presentation explains a real ring and recalculates when a person leaves', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#items')
  await page.getByRole('button', { name: 'Watch demo' }).click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Connect three people').click()
  await expect(page.getByText('3 of 4 matched')).toBeVisible()
  await expect(page.locator('.theatre')).toHaveAttribute('data-ready', 'true', { timeout: 15000 })
  await button('Rotate right').click()
  await button('Zoom in').click()
  await button('Show all stands').click()
  await button('Visit Alice').click()
  await expect(page.locator('.stand-details')).toContainText('Headphones')
  await button('Sam leaves').click()
  await expect(page.locator('.stand-list')).not.toContainText('Sam')
  await button('A new way around').click()
  await expect(page.getByText('3 of 3 matched')).toBeVisible()
  await button('Preview transfer').click()
  await expect(page.getByText('Gifts delivered on screen')).toBeVisible({ timeout: 10000 })
  await button('Simple').click()
  await expect(page.locator('.stand-list')).toContainText('Film camera')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
})
test('ordinary listings keep the simple diagram with optional exploration', async ({ page }) => {
  await page.goto('/#matches')
  await page.getByRole('button', { name: /Loop Finder/ }).click()
  await page.getByText('Explore in 3D').click()
  await expect(page.getByText('3 of 3 matched')).toBeVisible()
  await page.getByRole('button', { name: 'Back to diagram' }).click()
  await expect(page.getByText('Accept & invite both')).toBeVisible()
})
test('missing graphics support keeps the network accessible', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
  })
  await page.goto('/#live/show')
  await expect(page.getByText(/3D is unavailable/)).toBeVisible()
  await page.getByLabel('Scenario').selectOption('pair')
  await expect(page.getByText('2 of 2 matched')).toBeVisible()
})

test('local camera reader recognizes the session markers and ignores unrelated codes', async ({
  page,
}) => {
  await page.goto('/')

  const ids = ['123456abcdef', '654321abcdef']
  const codes = [...ids, 'not-a-participant'].map(
    (id) =>
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        renderToStaticMarkup(
          createElement(QRCodeSVG, {
            xmlns: 'http://www.w3.org/2000/svg',
            value: marker(id),
            level: 'M',
            size: 164,
            marginSize: 4,
          }),
        ),
      ),
  )
  const found = await page.evaluate(
    async ({ ids, codes }) => {
      const source = '/src/plaza/screenScan.ts'
      const { scanFrame } = await import(source)
      const canvas = document.createElement('canvas')
      canvas.width = 660
      canvas.height = 240
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, 660, 240)
      for (const [i, url] of codes.entries()) {
        const img = new Image()
        img.src = url
        await img.decode()
        ctx.drawImage(img, 20 + i * 210, 25, 164, 164)
      }
      return scanFrame(ctx.getImageData(0, 0, 660, 240), ids, {})
    },
    { ids, codes },
  )
  expect(Object.keys(found).sort()).toEqual(['123456abcdef', '654321abcdef'])
  expect(found['123456abcdef'].x).toBeLessThan(found['654321abcdef'].x)
})
