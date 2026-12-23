import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

const profile = (page: Page) => page.getByRole('navigation').getByText('Profile', { exact: true })
const signIn = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' })

function session(id: 'guest' | 'member') {
  return {
    access_token: id + '-token',
    refresh_token: id + '-refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id,
      is_anonymous: id === 'guest',
      app_metadata: { provider: id === 'guest' ? 'anonymous' : 'google' },
      user_metadata: id === 'guest' ? {} : { full_name: 'Alice Chang' },
    },
  }
}

// Keep the Supabase SDK, popup and callback real. Only the external services are simulated.
async function openProfile(page: Page, result: 'success' | 'denied' | 'disabled' | 'android') {
  const calls = { signup: 0, settings: 0, authorize: 0, token: 0, logout: 0 }
  const context = page.context()
  let challenge: string | null = null
  await context.routeWebSocket('wss://mock.supabase.co/**', () => {})
  await context.route(/^https:/, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== 'https://mock.supabase.co') return route.abort()
    const { pathname, searchParams } = url
    const member = request.headers().authorization === 'Bearer member-token'
    const id = member ? 'member' : 'guest'
    switch (pathname) {
      case '/auth/v1/signup':
        calls.signup++
        return route.fulfill({ json: session('guest') })
      case '/auth/v1/settings':
        calls.settings++
        return route.fulfill({ json: { external: { google: result !== 'disabled' } } })
      case '/auth/v1/authorize': {
        calls.authorize++
        // The guest credentials and pending PKCE verifier must stay in memory.
        await expectStorage(page)
        expect(searchParams.get('provider')).toBe('google')
        expect(searchParams.get('code_challenge_method')?.toLowerCase()).toBe('s256')
        challenge = searchParams.get('code_challenge')
        const callback = new URL(searchParams.get('redirect_to')!)
        if (result === 'android') {
          expect(callback.href).toBe('com.hejahuk.giftloop://auth/callback')
          return route.fulfill({ body: callback.href + '?code=test-code' })
        }
        expect(request.frame().page()).not.toBe(page)
        expect(callback.origin).toBe(new URL(page.url()).origin)
        expect(callback.pathname).toBe('/oauth-callback.html')
        expect(callback.searchParams.get('request')).toBeTruthy()
        if (result === 'success') callback.searchParams.set('code', 'test-code')
        else callback.searchParams.set('error', 'access_denied')
        return route.fulfill({ status: 302, headers: { location: callback.href } })
      }
      case '/auth/v1/token': {
        calls.token++
        if (searchParams.get('grant_type') === 'refresh_token') {
          expect(request.postDataJSON().refresh_token).toBe('member-refresh')
          return route.fulfill({ json: { ...session('member'), refresh_token: 'rotated-refresh' } })
        }
        expect(searchParams.get('grant_type')).toBe('pkce')
        const { auth_code, code_verifier } = request.postDataJSON()
        expect(auth_code).toBe('test-code')
        expect(createHash('sha256').update(code_verifier).digest('base64url')).toBe(challenge)
        return route.fulfill({
          json: {
            ...session('member'),
            provider_token: 'google-access',
            provider_refresh_token: 'google-refresh',
          },
        })
      }
      case '/auth/v1/logout':
        calls.logout++
        expect(member).toBe(true)
        expect(searchParams.get('scope')).toBe('local')
        return route.fulfill({ status: 204 })
      case '/rest/v1/rpc/giftloop_act':
        if (member) expect(request.postDataJSON().args.name).toBe('Alice Chang')
        return route.fulfill({ json: id })
      case '/rest/v1/rpc/giftloop_snapshot_v2':
        return route.fulfill({
          json: {
            uid: id,
            profiles: [{ id, name: member ? 'Alice Chang' : 'Guest', photo: '', location: '' }],
            listings: [],
            matches: [],
            messages: [],
          },
        })
      default:
        return route.abort()
    }
  })
  await page.goto('/')
  await profile(page).click()
  await expect(page.getByRole('heading', { name: 'Guest' })).toBeVisible()
  return calls
}

async function expectStorage(page: Page, signedIn = false) {
  const storage = await page.evaluate(async () => ({
    local: localStorage.length,
    tab: Object.values(sessionStorage),
    databases: (await indexedDB.databases()).length,
  }))
  expect(storage.local).toBe(0)
  expect(storage.tab.join('')).not.toContain('provider_token')
  expect(storage.tab.join('')).not.toContain('provider_refresh_token')
  expect(storage.databases).toBe(0)
  expect(storage.tab).toEqual(signedIn ? [expect.stringContaining('member-token')] : [])
}

test('Google sign-in survives a localhost reload in this tab until sign-out', async ({ page }) => {
  const calls = await openProfile(page, 'success')
  const member = page.getByRole('heading', { name: 'Alice Chang' })
  const guest = page.getByRole('heading', { name: 'Guest' })
  await expectStorage(page)
  await signIn(page).click()
  await expect(member).toBeVisible()
  await expectStorage(page, true)

  await page.reload()
  await expect(member).toBeVisible()
  await expectStorage(page, true)
  expect(calls).toEqual({ signup: 1, settings: 1, authorize: 1, token: 1, logout: 0 })

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'My Items' })).toBeVisible()
  await profile(page).click()
  await expect(guest).toBeVisible()
  await expectStorage(page)
  await page.reload()
  await expect(guest).toBeVisible()
  await expectStorage(page)
  expect(calls).toEqual({ signup: 3, settings: 1, authorize: 1, token: 1, logout: 1 })
})

test('an expired localhost session renews on reload without another Google sign-in', async ({
  page,
}) => {
  const calls = await openProfile(page, 'success')
  const member = page.getByRole('heading', { name: 'Alice Chang' })
  await signIn(page).click()
  await expect(member).toBeVisible()
  await page.evaluate(() => {
    const key = sessionStorage.key(0)!
    const stored = JSON.parse(sessionStorage.getItem(key)!)
    sessionStorage.setItem(key, JSON.stringify({ ...stored, expires_at: 1 }))
  })
  await page.reload()
  await expect(member).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(Object.values(sessionStorage)[0]).refresh_token)).toBe(
    'rotated-refresh',
  )
  expect(calls).toEqual({ signup: 1, settings: 1, authorize: 1, token: 2, logout: 0 })
})

for (const outcome of ['disabled', 'denied'] as const) {
  test('Google ' + outcome + ' leaves the guest profile intact', async ({ page }) => {
    const calls = await openProfile(page, outcome)
    await signIn(page).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Guest' })).toBeVisible()
    await expect(signIn(page)).toBeEnabled()
    expect(calls).toEqual({
      signup: 1,
      settings: 1,
      authorize: outcome === 'disabled' ? 0 : 1,
      token: 0,
      logout: 0,
    })
    await expectStorage(page)
  })
}

test('Android opens the system browser and accepts only the GiftLoop OAuth deep link', async ({
  page,
}) => {
  await page.addInitScript(() => {
    type Handler = (event: { payload: string[] }) => void
    let listener: Handler | undefined
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        transformCallback: (handler: Handler) => handler,
        async invoke(command: string, args: { event: string; handler: Handler; url: string }) {
          if (command === 'plugin:event|listen' && args.event === 'deep-link://new-url') {
            listener = args.handler
            return 1
          }
          if (command === 'plugin:opener|open_url' && listener) {
            // Simulate the browser returning to the WebView after an unrelated intent.
            const callback = await (await fetch(args.url)).text()
            listener({ payload: ['com.hejahuk.giftloop://auth/other?code=wrong-code'] })
            listener({ payload: [callback] })
            return
          }
          if (command === 'plugin:event|unlisten') return
          throw new Error('Unexpected Tauri call ' + command)
        },
      },
      __TAURI_EVENT_PLUGIN_INTERNALS__: {
        unregisterListener: () => {
          listener = undefined
        },
      },
    })
  })
  const calls = await openProfile(page, 'android')
  await signIn(page).click()
  await expect(page.getByRole('heading', { name: 'Alice Chang' })).toBeVisible()
  expect(calls).toEqual({ signup: 1, settings: 1, authorize: 1, token: 1, logout: 0 })
  await expectStorage(page)
})

test('a live offer lands in the box once and loading an existing match does not replay it', async ({
  page,
}) => {
  await openProfile(page, 'success')
  const uid = 'guest'
  const profiles = [
    { id: uid, name: 'Guest', notifyMatches: true },
    { id: 'local', name: 'Jo' },
  ]
  const listings = [
    { id: 'p', name: 'Plant', ownerId: uid },
    { id: 's', name: 'Skateboard', ownerId: 'local' },
  ].map((i) => ({ ...i, status: 'active', photo: '', wants: [] }))
  const matches = [
    {
      id: 'trade',
      userIds: [uid, 'local'],
      itemIds: ['p', 's'],
      requestedBy: 'local',
      status: 'pending',
      accepted: [],
      createdAt: 1,
      updatedAt: 1,
    },
  ]
  await page.route('**/rpc/giftloop_snapshot_v2', (route) =>
    route.fulfill({ json: { uid, profiles, listings, matches, messages: [] } }),
  )
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  const box = page.locator('.incoming-box')
  await expect(box).toBeVisible()
  await expect(page.locator('.toast')).toContainText('Jo is interested')
  await expect(box).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Guest' })).toBeVisible()
  await expect(box).toHaveCount(0)
})

test('shared demo profiles open their existing items even when no listings are active', async ({
  page,
}) => {
  await openProfile(page, 'success')
  await page.setViewportSize({ width: 320, height: 630 })
  const profiles = [
    { id: 'guest', name: 'Alex Lim', location: 'Singapore' },
    { id: 'partner', name: 'Emma Tan', location: 'Singapore' },
  ]
  const listings = [
    { id: 'headphones', ownerId: 'guest', name: 'Wireless Headphones' },
    { id: 'bottle', ownerId: 'partner', name: 'Water Bottle' },
  ].map((item) => ({
    ...item,
    status: 'reserved',
    swapId: 'trade',
    condition: 'Excellent',
    wants: [],
    photo: '',
    createdAt: 1,
  }))
  const trade = {
    id: 'trade',
    userIds: ['guest', 'partner'],
    accepted: ['guest', 'partner'],
    itemIds: ['headphones', 'bottle'],
    status: 'confirmed',
    createdAt: 1,
    updatedAt: 1,
  }
  await page.route('**/rpc/giftloop_snapshot_v2', (route) =>
    route.fulfill({
      json: {
        uid: 'guest',
        demoUsername: 'alex',
        profiles,
        listings,
        matches: [trade],
        messages: [],
      },
    }),
  )
  await page.goto('/#items')
  await page.reload()
  const button = (name: RegExp) => page.getByRole('button', { name })
  await expect(button(/^Arranged/)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Wireless Headphones')).toBeVisible()
  await expect(page.getByText('List your first item')).toHaveCount(0)
  await button(/^Active/).click()
  await expect(page.getByText('No active listings')).toBeVisible()
  await expect(button(/^Arranged/).locator('span')).toBeVisible()
  await button(/^View arranged/).click()
  await expect(page.getByText('Wireless Headphones')).toBeVisible()
  await profile(page).click()
  await button(/^Arranged items/).click()
  await expect(page.getByText('Wireless Headphones')).toBeVisible()
  await page.getByRole('navigation').getByText('Explore').click()
  await expect(page.getByText('No other listings yet')).toBeVisible()
  await expect(page.getByText('Water Bottle')).toHaveCount(0)
  for (const item of listings) item.status = 'swapped'
  trade.status = 'completed'
  await page.goto('/#items')
  await page.reload()
  await expect(button(/^Swapped/)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Wireless Headphones')).toBeVisible()
})

for (const step of ['signup', 'signin', 'recover'] as const)
  test('Email ' + step + ' with the SDK', async ({ page }) => {
    await openProfile(page, 'success')
    const member = {
      ...session('member'),
      user: { ...session('member').user, app_metadata: { provider: 'email' }, email: 'a@example.com' },
    }
    await page.route('**/auth/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      const args = route.request().postDataJSON()
      if (path.endsWith('signup')) return route.fulfill({ json: member.user })
      if (path.endsWith('recover')) return route.fulfill({ json: {} })
      if (path.endsWith('user')) {
        expect(args.password).toBe('passphrase-demo')
        return route.fulfill({ json: member.user })
      }
      if (path.endsWith('verify')) {
        expect(args.type).toBe(step === 'recover' ? 'recovery' : 'email')
        if (args.token !== '123456') return route.fulfill({ status: 400, json: { message: 'invalid' } })
      }
      return route.fulfill({ json: member })
    })
    await page.getByText('Continue with email').click()
    await page.getByLabel('Email address').fill('a@example.com')
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    if (step === 'signup') await click('Create account')
    if (step === 'recover') {
      await click('Forgot password?')
      await click('Send reset code')
    }
    await page.locator('[name=password]').fill('passphrase-demo')
    if (step === 'signin') await click('Sign in')
    else {
      if (step === 'signup') await click('Create account')
      const submit = step === 'recover' ? 'Set new password' : 'Verify email'
      await page.getByLabel('Email code').fill('654321')
      await click(submit)
      await expect(page.getByRole('alert')).toContainText('Check the code')
      await page.getByLabel('Email code').fill('123456')
      await click(submit)
    }
    await expect(page.getByText(/Signed in with email/)).toBeVisible()
    await expectStorage(page, true)
  })

test('Play opens a private town on demand, tracks 100 stalls and releases the game on exit', async ({
  page,
}) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await openProfile(page, 'success')
  const people = Array.from({ length: 100 }, (_, plot) => ({
    id: 'seat' + plot,
    plot,
    name: plot ? 'Player ' + plot : 'Guest',
    gift: plot === 99 ? 'Silver bracelet' : '',
    description: plot === 99 ? 'Adjustable clasp' : '',
    wants: [],
    online: true,
  }))
  let created = 0,
    polls = 0
  const room = {
    code: 'ABCDEF01',
    stream: 'town',
    me: 'seat0',
    host: 'seat0',
    listed: false,
    capacity: 100,
    title: 'Riverside town',
    theme: 'plaza',
    revision: 1,
    plan: 1,
    start: null,
    expires: Date.now() + 14400000,
    people,
    history: [],
    from: {},
  }
  await page.route('**/rpc/giftloop_room', async (route) => {
    const { op, args } = route.request().postDataJSON()
    expect(args.village).toBe(2)
    if (op === 'list')
      return route.fulfill({ json: { rooms: created ? [{ ...room, joined: true, total: 100 }] : [] } })
    if (op === 'create') {
      expect(args).toMatchObject({ capacity: 100, listed: false, sharePhoto: false })
      created++
    }
    return route.fulfill({ json: { ...room, time: Date.now() } })
  })
  await page.route('**/rpc/giftloop_walkers', (route) => {
    polls++
    return route.fulfill({ json: [{ seat: 'seat99', x: 0, z: 3, heading: 0, stamp: Date.now() }] })
  })
  await page.route('**/rpc/giftloop_walk', (route) => route.fulfill({ json: true }))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.getByRole('navigation').getByText('My Items', { exact: true }).click()
  await expect(button('Play')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  expect(
    await page.evaluate(() =>
      performance.getEntriesByType('resource').some((r) => r.name.includes('villageScene')),
    ),
  ).toBe(false)
  await button('Play').click()
  const game = page.locator('dialog.village')
  await expect(game).toHaveAttribute('data-ready', 'true', { timeout: 18000 })
  await expect(game.locator('.mini-pin')).toHaveCount(100)
  await expect(game.locator('.mini-pin[data-name="Player 99"]')).toHaveAttribute('data-x', '0.00')
  expect(polls).toBeGreaterThan(0)
  expect(
    await game.evaluate(
      (d) => d.clientWidth === innerWidth && Math.abs(d.clientHeight - innerHeight) < 2,
    ),
  ).toBeTruthy()
  await button('Map').click()
  await expect(game.locator('.map-stand')).toHaveCount(100)
  await button('Walk').click()
  await button('People and gifts, 100 in room').click()
  await page.getByRole('searchbox', { name: 'Find a person or gift' }).fill('silver bracelet')
  await expect(game.locator('.stand-list button')).toHaveCount(1)
  await game.locator('.stand-list button').click()
  await expect(game.locator('.village-inspect')).toContainText('Adjustable clasp')
  await page.keyboard.press('Escape')
  await expect(game.locator('.village-inspect')).toHaveCount(0)
  await button('Back to room').click()
  await expect(game).toHaveCount(0)
  await expect(page.locator('.stand-list button')).toHaveCount(100)
  await page.reload()
  await expect(button('Play')).toBeVisible()
  await expect(game).toHaveCount(0)
  await page.getByRole('navigation').getByText('My Items', { exact: true }).click()
  await button('Play').click()
  await expect(game).toHaveAttribute('data-ready', 'true', { timeout: 16000 })
  await page.keyboard.press('Escape')
  await expect(game).toHaveCount(0)
  expect(created).toBe(1)
  expect(errors).toEqual([])
})
