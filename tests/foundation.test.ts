import test from 'node:test'
import assert from 'node:assert/strict'
import { checkPublicConfig } from '../src/data/config'
import { swapDatabase } from './shared-db'
test('public config fails before bundling partial or private settings', () => {
  const valid = {
    VITE_SUPABASE_URL: 'https://project.example',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_public',
  }
  checkPublicConfig({})
  checkPublicConfig(valid)
  checkPublicConfig({ ...valid, VITE_SUPABASE_URL: 'http://localhost:54321' })
  for (const bad of [
    { VITE_SUPABASE_URL: 'https://test.example' },
    { ...valid, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_fake' },
    { ...valid, VITE_SERVICE_ROLE: 'no' },
    { ...valid, VITE_SUPABASE_URL: 'http://test.example' },
  ])
    assert.throws(() => checkPublicConfig(bad))
})
test('catalog indexes preserve existing visibility and support pending offers', async (t) => {
  const { person, view, save } = await swapDatabase(t, 16)
  const a = await person('A'),
    b = await person('B')
  assert.deepEqual((await view(a)).listings, [])
  await save(a, 'Bag', ['Book'])
  await save(b, 'Book', ['Bag'])
  assert.equal((await view(a)).matches.length, 1)
})
