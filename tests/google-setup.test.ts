import test from 'node:test'
import assert from 'node:assert/strict'
import { setupGoogle } from '../scripts/setup-google.mjs'

const config = {
  VITE_SUPABASE_URL: 'https://example.supabase.co/',
  GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  SUPABASE_ACCESS_TOKEN: 'test-token',
  GIFTLOOP_WEB_ORIGINS: 'http://localhost:5173,https://giftloop.example/',
}

test('Google setup preserves existing Supabase redirects and updates only the Google provider and callbacks', async () => {
  const previous = 'https://other.example/account,com.hejahuk.giftloop://auth/callback'
  const methods: string[] = []
  const ref = await setupGoogle(config, async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.supabase.com/v1/projects/example/config/auth')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer test-token')
    methods.push(init.method!)
    if (init.method === 'GET') return Response.json({ uri_allow_list: previous })
    assert.deepEqual(JSON.parse(String(init.body)), {
      external_google_enabled: true,
      external_google_client_id: config.GOOGLE_CLIENT_ID,
      external_google_secret: config.GOOGLE_CLIENT_SECRET,
      uri_allow_list:
        previous +
        ',http://localhost:5173/oauth-callback.html?request=*,https://giftloop.example/oauth-callback.html?request=*',
    })
    return Response.json({})
  })
  assert.equal(ref, 'example')
  assert.deepEqual(methods, ['GET', 'PATCH'])
})

test('Google setup refuses unsafe destinations or missing credentials before sending a request', async () => {
  let calls = 0
  for (const invalid of [
    { GOOGLE_CLIENT_SECRET: '' },
    { SUPABASE_ACCESS_TOKEN: '' },
    { VITE_SUPABASE_URL: 'https://other.example' },
    { GIFTLOOP_WEB_ORIGINS: 'http://giftloop.example' },
    { GIFTLOOP_WEB_ORIGINS: 'https://*.example.com' },
  ]) {
    await assert.rejects(
      setupGoogle({ ...config, ...invalid }, async () => {
        calls++
      }),
    )
  }
  assert.equal(calls, 0)
})

test('Google setup accepts an empty allowlist and keeps API error bodies private', async () => {
  await assert.rejects(
    setupGoogle(config, async (_url: string, init: RequestInit) =>
      init.method === 'GET'
        ? Response.json({ uri_allow_list: null })
        : new Response('test-secret', { status: 403 }),
    ),
    { message: 'Supabase Auth configuration PATCH failed (HTTP 403).' },
  )
})
