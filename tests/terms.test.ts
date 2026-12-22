import test from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'
test('publish validates limits, ranks, pause/resume and stale edits', async (t) => {
  const { db, person, view, as } = await swapDatabase(t, 18)
  const a = await person('Ada'),
    b = await person('Bao')
  async function publish(uid: string, category: string, wants: string[], terms: object) {
    await as(uid)
    return (
      await db.query<{ id: string }>('select public.giftloop_publish($1::jsonb) id', [
        JSON.stringify({
          name: category,
          category,
          wants,
          terms,
          photo: uid + '/items/a.jpg',
          description: '',
          condition: 'Good',
        }),
      ])
    ).rows[0].id
  }
  const wants = ['Bag', 'Mug', 'Laptop']
  await assert.rejects(publish(a, 'Book', ['Bag', 'Bag'], {}))
  await assert.rejects(publish(a, 'Book', wants, { minimum: 10, maximum: 1 }))
  const id = await publish(a, 'Book', wants, { minimum: 5, area: 'Paris', local: true, brand: 'ABC' })
  await publish(b, 'Bag', ['Book', 'TV', 'Laptop'], { value: 3, area: 'Paris' })
  assert.equal((await view(a)).matches.length, 0)
  await publish(b, 'Bag', ['Book', 'TV', 'Laptop'], { value: 8, area: 'Paris' })
  assert.equal((await view(a)).matches.length, 1)
  const item = (await view(a)).listings.find((i) => i.id === id)!
  assert.deepEqual(item.wants, wants)
  assert.equal(item.terms?.brand, 'ABC')
  const pause = (p: boolean) => db.query('select public.giftloop_availability($1,$2)', [id, p])
  await pause(true)
  assert.equal((await view(b)).listings.find((i) => i.id === id)?.status === 'active', false)
  await assert.rejects(pause(false))
  await as(a)
  await pause(false)
  assert.equal((await view(a)).listings.find((i) => i.id === id)?.status, 'active')
  await assert.rejects(db.query('select public.giftloop_publish($1::jsonb)', [JSON.stringify(item)]))
})
