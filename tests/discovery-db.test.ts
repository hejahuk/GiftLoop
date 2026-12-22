import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'

test('wishlist entries are private, isolated, idempotent and removed on withdrawal', async (t) => {
  const { as, db, person, save, act, view } = await swapDatabase(t, 9)
  const a = await person('A'),
    b = await person('B'),
    demo = await person('emma', 'demo')
  const id = await save(a, 'Guitar', ['Phone'])
  const pin = async (user: string, saving = true) => {
    await as(user)
    await db.query('select public.giftloop_wishlist($1,$2)', [id, saving])
  }
  await assert.rejects(pin(a))
  await assert.rejects(pin(demo))
  await pin(b)
  await pin(b)
  const saved = async (user: string) => (await view(user)).profiles.find((p) => p.id === b)?.saved
  assert.deepEqual(await saved(b), [id])
  assert.equal(await saved(a), undefined)
  await pin(b, false)
  assert.deepEqual(await saved(b), [])
  await pin(b)
  await act(a, 'delete', { id })
  assert.deepEqual(await saved(b), [])
})

test('publishing preserves ordered angles and rejects other owners’ files', async (t) => {
  const { as, db, person, view } = await swapDatabase(t, 10)
  const a = await person('A'),
    b = await person('B')
  const path = (user: string) => user + '/items/' + crypto.randomUUID() + '.jpg'
  const publish = async (angles: string[]) => {
    await as(a)
    await db.query('select public.giftloop_publish($1::jsonb)', [
      JSON.stringify({
        angles,
        name: 'Camera',
        description: '',
        photo: path(a),
        condition: 'Good',
        category: 'Camera',
        wants: ['Bag'],
      }),
    ])
  }
  await assert.rejects(publish([path(b)]))
  await assert.rejects(publish(Array(12).fill(path(a))))
  const photos = [path(a), path(a)]
  await publish(photos)
  assert.deepEqual((await view(b)).listings[0].angles, photos)
})
