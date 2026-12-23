import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'

test('only compatible boxes match and only their recipients can see their contents after completion', async (t) => {
  const { person, act, publish, view, save, unwrap, fileAllowed, completeAll } = await swapDatabase(t)
  const a = await person('A'),
    b = await person('B'),
    c = await person('C')
  const band = 'S$25–49'
  const photo = (user: string) => user + '/mystery/' + crypto.randomUUID() + '.jpg'
  const privatePhoto = photo(a)
  const pub = (
    user: string,
    category: string,
    wants: string[],
    mystery = band,
    path = photo(user),
  ) =>
    publish(user, {
      name: 'Confidential',
      description: 'In the bag',
      condition: 'Excellent',
      mystery,
      photo: path,
      category,
      wants,
    })

  await assert.rejects(pub(b, 'Mug', ['Guitar'], band, privatePhoto))
  await assert.rejects(pub(b, 'Mug', ['Guitar'], 'invalid'))
  const x = await pub(a, 'Mug', ['Guitar'], band, privatePhoto)
  const y = await save(b, 'Guitar', ['Mug'])
  await save(b, 'Guitar', ['Mug'], y)
  await pub(c, 'Guitar', ['Book'])
  await pub(c, 'Guitar', ['Mug'], 'Under S$10')
  assert.equal((await view(a)).matches.length, 0)
  const z = await pub(b, 'Guitar', ['Mug'])
  const initial = await view(a)
  assert.equal(initial.matches.length, 1)
  const match = initial.matches[0]
  const id = match.id
  assert.deepEqual(new Set(match.itemIds), new Set([x, z]))
  assert.equal(await fileAllowed(a, privatePhoto), true)
  assert.equal(await fileAllowed(c, privatePhoto), false)

  const sealed = async () => {
    const box = (await view(b)).listings.find((i) => i.id === x)!
    assert.equal(box.name, 'Mystery box · Mug')
    assert.equal(box.photo, '')
    assert.equal(box.description, '')
    assert.equal(await fileAllowed(b, privatePhoto), false)
  }
  await sealed()
  await assert.rejects(act(b, 'request', { id: y, targetId: x }))
  await assert.rejects(act(b, 'bundle', { itemIds: [x, y, z], itemRevisions: [1, 2, 1] }))
  await assert.rejects(save(a, 'Guitar', ['Mug'], x))
  await assert.rejects(act(b, 'counter', { id, offerId: y }))
  await act(a, 'accept', { id })
  await act(b, 'accept', { id })
  await sealed()
  await assert.rejects(unwrap(b, id))
  await completeAll(id, [a, b], match.itemIds, match.revision)
  await assert.rejects(unwrap(c, id))
  await unwrap(a, id)
  await sealed()
  await unwrap(b, id)
  await unwrap(b, id)
  assert.equal(await fileAllowed(b, privatePhoto), true)
  assert.equal(await fileAllowed(c, privatePhoto), false)
  assert.equal((await view(b)).listings.find((i) => i.id === x)?.name, 'Confidential')
})
