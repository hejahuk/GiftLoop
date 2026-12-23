import test from 'node:test'
import assert from 'node:assert/strict'
import { checkPublicConfig } from '../src/data/config'
import { swapDatabase } from './shared-db'

test('public config fails before bundling partial or private settings', () => {
  const valid = {
    VITE_FIREBASE_API_KEY: 'AIzaSyFakePublicKey123',
    VITE_FIREBASE_AUTH_DOMAIN: 'giftloop-test.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'giftloop-test',
    VITE_FIREBASE_STORAGE_BUCKET: 'giftloop-test.firebasestorage.app',
    VITE_FIREBASE_APP_ID: '1:123456:web:abcdef',
  }
  checkPublicConfig({})
  checkPublicConfig(valid)
  checkPublicConfig({ ...valid, VITE_FIREBASE_USE_EMULATOR: 'true' })
  for (const bad of [
    { VITE_FIREBASE_PROJECT_ID: 'giftloop-test' },
    { ...valid, VITE_FIREBASE_PROJECT_ID: 'Invalid_ID!' },
    { ...valid, VITE_FIREBASE_AUTH_DOMAIN: 'https://bad.domain' },
    { ...valid, VITE_SERVICE_ROLE: 'no' },
    { ...valid, VITE_FIREBASE_SECRET_KEY: 'nope' },
  ]) {
    assert.throws(() => checkPublicConfig(bad))
  }
})

test('catalog preserves visibility and supports pending offers', async (t) => {
  const { person, view, save } = await swapDatabase(t)
  const a = await person('A'),
    b = await person('B')
  assert.deepEqual((await view(a)).listings, [])
  await save(a, 'Bag', ['Book'])
  await save(b, 'Book', ['Bag'])
  assert.equal((await view(a)).matches.length, 1)
})
