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
      user_metadata: id === 'guest' ? {} : { full_name: 'Alice Chang' },
    },
  }
}

// Keep the Supabase SDK, popup and callback real. Only the external services are simulated.
async function openProfile(page: Page, result: 'success' | 'denied' | 'disabled' | 'android') {
  const calls = { settings: 0, authorize: 0, token: 0, logout: 0 }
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
        return route.fulfill({ json: session('guest') })
      case '/auth/v1/settings':
        calls.settings++
        return route.fulfill({ json: { external: { google: result !== 'disabled' } } })
      case '/auth/v1/authorize': {
        calls.authorize++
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
        expect(searchParams.get('grant_type')).toBe('pkce')
        const { auth_code, code_verifier } = request.postDataJSON()
        expect(auth_code).toBe('test-code')
        expect(createHash('sha256').update(code_verifier).digest('base64url')).toBe(challenge)
        return route.fulfill({ json: session('member') })
      }
      case '/auth/v1/logout':
        calls.logout++
        expect(member).toBe(true)
        expect(searchParams.get('scope')).toBe('local')
        return route.fulfill({ status: 204 })
      case '/rest/v1/rpc/giftloop_act':
        if (member) expect(request.postDataJSON().args.name).toBe('Alice Chang')
        return route.fulfill({ json: id })
      case '/rest/v1/rpc/giftloop_snapshot':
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

async function expectNoStorage(page: Page) {
  expect(
    await page.evaluate(async () => [
      localStorage.length,
      sessionStorage.length,
      (await indexedDB.databases()).length,
    ]),
  ).toEqual([0, 0, 0])
}

test('Google sign-in exchanges a PKCE code, switches profile and signs out to guest', async ({
  page,
}) => {
  const calls = await openProfile(page, 'success')
  await signIn(page).click()
  await expect(page.getByRole('heading', { name: 'Alice Chang' })).toBeVisible()
  await expectNoStorage(page)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'My Items' })).toBeVisible()
  await profile(page).click()
  await expect(page.getByRole('heading', { name: 'Guest' })).toBeVisible()
  expect(calls).toEqual({ settings: 1, authorize: 1, token: 1, logout: 1 })
  await expectNoStorage(page)
})

for (const outcome of ['disabled', 'denied'] as const) {
  test('Google ' + outcome + ' leaves the guest profile intact', async ({ page }) => {
    const calls = await openProfile(page, outcome)
    await signIn(page).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Guest' })).toBeVisible()
    await expect(signIn(page)).toBeEnabled()
    expect(calls).toEqual({
      settings: 1,
      authorize: outcome === 'disabled' ? 0 : 1,
      token: 0,
      logout: 0,
    })
    await expectNoStorage(page)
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
  expect(calls).toEqual({ settings: 1, authorize: 1, token: 1, logout: 0 })
  await expectNoStorage(page)
})
