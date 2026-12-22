import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'
test('only compatible boxes match and only their recipients can see their contents after completion', async (t) => {
  const { db, as, person, act, view, save } = await swapDatabase(t, 13)
  const a = await person('A'),
    b = await person('B'),
    c = await person('C'),
    d = await person('emma', 'demo')
  const band = 'S$25–49'
  const photo = (user: string) => user + '/mystery/' + crypto.randomUUID() + '.jpg'
  const privatePhoto = photo(a)
  const publish = async (
    user: string,
    category: string,
    wants: string[],
    mystery = band,
    path = photo(user),
  ) => {
    await as(user)
    const args = {
      name: 'Confidential',
      description: 'In the bag',
      condition: 'Excellent',
      mystery,
      photo: path,
      category,
      wants,
    }
    return (
      await db.query<{ id: string }>('select public.giftloop_publish($1::jsonb) id', [
        JSON.stringify(args),
      ])
    ).rows[0].id
  }
  const canRead = async (user: string) => {
    await as(user)
    return (
      await db.query<{ ok: boolean }>('select public.giftloop_file_allowed($1,false) ok', [
        privatePhoto,
      ])
    ).rows[0].ok
  }
  await assert.rejects(publish(b, 'Mug', ['Guitar'], band, privatePhoto))
  await assert.rejects(publish(b, 'Mug', ['Guitar'], 'invalid'))
  const x = await publish(a, 'Mug', ['Guitar'], band, privatePhoto)
  const y = await save(b, 'Guitar', ['Mug'])
  await save(b, 'Guitar', ['Mug'], y)
  await publish(d, 'Guitar', ['Mug'])
  await publish(c, 'Guitar', ['Book'])
  await publish(c, 'Guitar', ['Mug'], 'Under S$10')
  assert.equal((await view(a)).matches.length, 0)
  const z = await publish(b, 'Guitar', ['Mug'])
  const initial = await view(a)
  assert.equal(initial.matches.length, 1)
  const id = initial.matches[0].id
  assert.deepEqual(new Set(initial.matches[0].itemIds), new Set([x, z]))
  assert.equal(await canRead(a), true)
  assert.equal(await canRead(c), false)
  const sealed = async () => {
    const box = (await view(b)).listings.find((i) => i.id === x)!
    assert.equal(box.name, 'Mystery box · Mug')
    assert.equal(box.photo, '')
    assert.equal(box.description, '')
    assert.equal(await canRead(b), false)
  }
  await sealed()
  await assert.rejects(act(b, 'request', { id: y, targetId: x }))
  await assert.rejects(act(b, 'bundle', { itemIds: [x, y, z], itemRevisions: [1, 2, 1] }))
  await assert.rejects(save(a, 'Guitar', ['Mug'], x))
  await assert.rejects(act(b, 'counter', { id, offerId: y }))
  await act(a, 'accept', { id })
  await act(b, 'accept', { id })
  await sealed()
  const unwrap = async (user: string) => {
    await as(user)
    await db.query('select public.giftloop_unwrap($1)', [id])
  }
  await assert.rejects(unwrap(b))
  await act(a, 'complete', { id })
  await assert.rejects(unwrap(c))
  await unwrap(a)
  await sealed()
  await unwrap(b)
  await unwrap(b)
  assert.equal(await canRead(b), true)
  assert.equal(await canRead(c), false)
  assert.equal((await view(b)).listings.find((i) => i.id === x)?.name, 'Confidential')
  assert.equal((await view(b, true)).listings.find((i) => i.id === x)?.photo, '')
})
