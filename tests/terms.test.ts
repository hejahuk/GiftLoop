import test from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'

test('publish validates limits, ranks, pause/resume and stale edits', async (t) => {
  const { person, view, publish, availability } = await swapDatabase(t)
  const a = await person('Ada'),
    b = await person('Bao')
  const pub = (uid: string, category: string, wants: string[], terms: object) =>
    publish(uid, {
      name: category,
      category,
      wants,
      terms,
      photo: uid + '/items/a.jpg',
      description: '',
      condition: 'Good',
    })

  const wants = ['Bag', 'Mug', 'Laptop']
  await assert.rejects(pub(a, 'Book', ['Bag', 'Bag'], {}))
  await assert.rejects(pub(a, 'Book', wants, { minimum: 10, maximum: 1 }))
  const id = await pub(a, 'Book', wants, { minimum: 5, area: 'Paris', local: true, brand: 'ABC' })
  await pub(b, 'Bag', ['Book', 'TV', 'Laptop'], { value: 3, area: 'Paris' })
  assert.equal((await view(a)).matches.length, 0)
  await pub(b, 'Bag', ['Book', 'TV', 'Laptop'], { value: 8, area: 'Paris' })
  assert.equal((await view(a)).matches.length, 1)
  const item = (await view(a)).listings.find((i) => i.id === id)!
  assert.deepEqual(item.wants, wants)
  assert.equal(item.terms?.brand, 'ABC')
  await availability(a, id, true)
  assert.equal((await view(b)).listings.find((i) => i.id === id)?.status === 'active', false)
  await assert.rejects(availability(b, id, false))
  await availability(a, id, false)
  assert.equal((await view(a)).listings.find((i) => i.id === id)?.status, 'active')
  await assert.rejects(publish(a, item as Record<string, unknown>))
})
