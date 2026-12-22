import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'

test('bundles validate both owners, hold all items together, preserve chat and resolve overlaps', async (t) => {
  const { person, act, save, view } = await swapDatabase(t, 11)
  const a = await person('A'),
    b = await person('B'),
    c = await person('C'),
    demo = await person('emma', 'demo')
  const x = await save(a, 'Mug', ['Book']),
    y = await save(a, 'Guitar', ['Phone'])
  const z = await save(b, 'Book', ['Mug']),
    w = await save(b, 'Camera', ['Guitar'])
  const stranger = await save(c, 'Phone', ['Guitar']),
    secret = await save(demo, 'Bag', ['Mug'])
  const propose = (itemIds: string[], user = a, replace?: string) =>
    act(user, 'bundle', { itemIds, itemRevisions: itemIds.map(() => 1), id: replace, revision: 1 })
  await assert.rejects(propose([x, x, z]))
  await assert.rejects(propose([x, y, secret]))
  await assert.rejects(propose([x, z, stranger]))
  await assert.rejects(propose([x, y, z], c))
  await assert.rejects(act(a, 'bundle', { itemIds: [x, y, z], itemRevisions: [1, 2, 1] }))
  const first = await propose([x, y, z])
  await assert.rejects(propose([z, y, x], b))
  await act(a, 'accept', { id: first, revision: 1 })
  await act(b, 'message', { id: first, text: 'Add the camera?' })
  const id = await propose([w, z, x, y], b, first)
  const pair = async (person: string) => (await view(person)).matches.find((m) => m.id === id)
  assert.equal((await pair(a))?.accepted.length, 0)
  assert.equal((await view(b)).matches.find((m) => m.id === first)?.status, 'declined')
  assert.equal((await view(a)).messages[0].matchId, first)
  await assert.rejects(act(c, 'message', { id, text: 'hello' }))
  await act(b, 'accept', { id, revision: 1 })
  assert.equal((await view(a)).listings.filter((i) => i.status === 'active').length, 5)
  await act(a, 'accept', { id, revision: 1 })
  assert.equal((await view(b)).listings.filter((i) => i.status === 'reserved').length, 4)
  assert.equal((await view(c)).matches[0].status, 'cancelled')
  await act(b, 'complete', { id })
  assert.equal((await view(a)).listings.filter((i) => i.status === 'swapped').length, 4)
  await act(b, 'rate', { id, stars: 5 })
  assert.equal((await view(b)).ratings?.[0].toId, a)
})

test('a one-for-one table proposal is an exact request with both approvals cleared', async (t) => {
  const { person, save, view, act } = await swapDatabase(t, 11)
  const a = await person('A'),
    b = await person('B')
  const x = await save(a, 'Camera', ['Mug']),
    y = await save(b, 'Book', ['Toy'])
  const id = await act(a, 'bundle', { itemIds: [y, x], itemRevisions: [1, 1] })
  const snapshot = await view(a)
  assert.deepEqual(snapshot.listings.find((i) => i.id === x)?.wantedItemIds, [y])
  assert.deepEqual(snapshot.matches[0].accepted, [])
  assert.equal(snapshot.matches[0].id, id)
  assert.equal((await view(b)).matches[0].requestedBy, a)
})
