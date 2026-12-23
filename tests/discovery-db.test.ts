import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'

test('wishlist entries are private, isolated, idempotent and removed on withdrawal', async (t) => {
  const { wishlist, person, save, act, view } = await swapDatabase(t)
  const a = await person('A'),
    b = await person('B')
  const id = await save(a, 'Guitar', ['Phone'])
  await assert.rejects(wishlist(a, id, true))
  await wishlist(b, id, true)
  await wishlist(b, id, true)
  const saved = async (user: string) => (await view(user)).profiles.find((p) => p.id === b)?.saved
  assert.deepEqual(await saved(b), [id])
  assert.equal(await saved(a), undefined)
  await wishlist(b, id, false)
  assert.deepEqual(await saved(b), [])
  await wishlist(b, id, true)
  await act(a, 'delete', { id })
  assert.deepEqual(await saved(b), [])
})

test('publishing preserves ordered angles and rejects other owners’ files', async (t) => {
  const { publish, person, view } = await swapDatabase(t)
  const a = await person('A'),
    b = await person('B')
  const path = (user: string) => user + '/items/' + crypto.randomUUID() + '.jpg'
  const pub = (angles: string[]) =>
    publish(a, {
      angles,
      name: 'Camera',
      description: '',
      photo: path(a),
      condition: 'Good',
      category: 'Camera',
      wants: ['Bag', 'Book', 'Mug'],
    })
  await assert.rejects(pub([path(b)]))
  await assert.rejects(pub(Array(12).fill(path(a))))
  const photos = [path(a), path(a)]
  await pub(photos)
  assert.deepEqual((await view(b)).listings[0].angles, photos)
})
