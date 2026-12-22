import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sessionOptions } from '../src/data/session'

const project = 'https://mock.supabase.co'

test('secure web tabs restore signed-in sessions on reload and clear them on logout', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const tab = new Map<string, string>()
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => tab.get(key) ?? null,
      setItem: (key: string, value: string) => tab.set(key, value),
      removeItem: (key: string) => tab.delete(key),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })

  function load() {
    const options = sessionOptions(project, true, false)
    assert.ok(options.persistSession && options.storage && options.storageKey)
    return { storage: options.storage, key: options.storageKey }
  }
  const first = load()
  first.storage.setItem(first.key + '-code-verifier', 'verifier')
  first.storage.setItem(first.key, JSON.stringify({ user: { id: 'guest', is_anonymous: true } }))
  assert.equal(tab.size, 0)
  const guest = sessionOptions(project, true, false)
  assert.ok(guest.storage && guest.storageKey && guest.rememberRoom)
  guest.storage.setItem(guest.storageKey, JSON.stringify({ user: { id: 'guest', is_anonymous: true } }))
  guest.rememberRoom('1234ABCD', Date.now() + 60000)
  const again = load()
  assert.equal(JSON.parse(again.storage.getItem(again.key)!).user.id, 'guest')
  guest.rememberRoom('1234ABCD', 0)
  assert.equal(tab.size, 0)

  const session = { user: { id: 'member' }, access_token: 'access', refresh_token: 'refresh' }
  first.storage.setItem(first.key, JSON.stringify({ ...session, provider_token: 'google' }))
  const reloaded = load()
  assert.deepEqual(JSON.parse(reloaded.storage.getItem(reloaded.key)!), session)
  reloaded.storage.removeItem(reloaded.key)
  const signedOut = load()
  assert.equal(signedOut.storage.getItem(signedOut.key), null)
})

test('native apps and insecure web pages keep sessions in memory only', () => {
  assert.equal(sessionOptions(project, true, true).persistSession, false)
  assert.equal(sessionOptions(project, false, false).persistSession, false)
})
