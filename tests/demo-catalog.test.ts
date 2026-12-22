import assert from 'node:assert/strict'
import { test } from 'node:test'
import { availableSample, demoProfiles } from '../src/data/presenters'
test('demo profiles can offer distinct follow-up items without duplicating reserved stock', () => {
  const categories = new Set<string>()
  for (const p of demoProfiles) {
    assert.equal(availableSample(p.username, [])?.title, p.title)
    assert.equal(availableSample(p.username, [{ category: p.category, status: 'active' }]), undefined)
    const reserved = { category: p.category, status: 'reserved' } as const
    const next = availableSample(p.username, [reserved])!
    assert.ok(next && !demoProfiles.some((x) => x.category === next.category))
    categories.add(next.category)
    assert.equal(
      availableSample(p.username, [reserved, { category: next.category, status: 'swapped' }]),
      undefined,
    )
  }
  assert.equal(categories.size, 4)
  assert.equal(availableSample(null, []), undefined)
})

import { swapDatabase } from './shared-db'
import { samePhoto } from '../src/data/demoPhotos'
test('demo picture detection tolerates JPEG noise and ignores failed loads', () => {
  const original = new Uint8ClampedArray([40, 120, 255, 255])
  assert.ok(samePhoto(original, new Uint8ClampedArray([41, 119, 254, 255])))
  assert.ok(!samePhoto(original, new Uint8ClampedArray([240, 121, 30, 255])))
  assert.ok(!samePhoto(null, null))
})
test('a repeated demo post does not create a duplicate, change swaps or constrain real members', async (t) => {
  const { save, act, person, view } = await swapDatabase(t, 14)
  const a = await person('emma', 'demo'),
    b = await person('alex', 'demo'),
    member = await person('M')
  const id = await save(a, 'Guitar', ['Phone'])
  await save(a, 'Guitar', ['Phone'], id)
  await assert.rejects(save(a, 'Guitar', ['Phone']), /already active/)
  await save(b, 'Phone', ['Guitar'])
  const match = (await view(a)).matches[0]
  await act(a, 'accept', { id: match.id, revision: match.revision })
  await act(b, 'accept', { id: match.id, revision: match.revision })
  await assert.rejects(save(a, 'Guitar', ['Phone']), /already active/)
  assert.equal((await view(a)).matches[0].status, 'confirmed')
  await save(member, 'Guitar', ['Phone'])
  await save(member, 'Guitar', ['Phone'])
})
