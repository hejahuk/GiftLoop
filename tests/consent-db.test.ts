import assert from 'node:assert/strict'
import { test } from 'node:test'
import { swapDatabase } from './shared-db'

test('Supabase binds each invitation and approval to the terms reviewed', async (t) => {
  const { person, act, save, view } = await swapDatabase(t, 8)
  const a = await person('A')
  const b = await person('B')
  const c = await person('C')

  await t.test('a changed loop must be reviewed again, even when categories still match', async () => {
    const x = await save(a, 'Guitar', ['Phone'])
    const y = await save(b, 'Phone', ['Notebook'])
    const z = await save(c, 'Notebook', ['Guitar'])
    const itemIds = [x, y, z]
    const id = await act(a, 'loop', { itemIds })
    await act(b, 'accept', { id })
    // A new photo changes the actual offer even if all names and categories are unchanged.
    await save(b, 'Phone', ['Notebook'], y)
    await assert.rejects(act(a, 'loop', { itemIds }), /listing changed/)
    await assert.rejects(act(a, 'loop', { itemIds, itemRevisions: [1, 1, 1] }), /listing changed/)
    const snapshot = await view(a)
    assert.equal(snapshot.matches[0].status, 'cancelled')
    const itemRevisions = itemIds.map((key) => snapshot.listings.find((i) => i.id === key)?.revision)
    assert.deepEqual(itemRevisions, [1, 2, 1])
    assert.equal(await act(a, 'loop', { itemIds, itemRevisions }), id)
    await assert.rejects(act(c, 'accept', { id, revision: 1 }), /offer changed/)
    const match = (await view(c)).matches[0]
    assert.equal(match.revision, 2)
    assert.deepEqual(match.accepted, [a])
    await act(b, 'accept', { id, revision: match.revision })
    await act(c, 'accept', { id, revision: match.revision })
    assert.equal((await view(a)).matches[0].status, 'confirmed')
  })

  await t.test('old pair approvals and offers cannot carry over to revised terms', async () => {
    const x = await save(a, 'Mug', ['Book'])
    const y = await save(b, 'Book', ['Mug'])
    const alternative = await save(a, 'Camera', ['Bicycle'])
    const original = (await view(a)).matches.find((m) => m.itemIds.includes(x))!
    const { id } = original
    assert.equal(original.revision, 1)
    await act(a, 'accept', { id })
    await save(b, 'Book', ['Mug'], y)
    await save(a, 'Camera', ['Bicycle'], alternative)
    await assert.rejects(act(b, 'accept', { id }), /offer changed/)
    await assert.rejects(act(b, 'accept', { id, revision: original.revision }), /offer changed/)
    await assert.rejects(
      act(a, 'counter', { id, offerId: alternative, revision: 1, offerRevision: 2 }),
      /offer changed/,
    )
    await assert.rejects(
      act(a, 'counter', { id, offerId: alternative, revision: 2, offerRevision: 1 }),
      /replacement item changed/,
    )
    const changed = (await view(a)).matches.find((m) => m.id === id)!
    assert.equal(changed.revision, 2)
    assert.deepEqual(changed.accepted, [])
    await act(b, 'accept', { id, revision: changed.revision })
    await act(a, 'counter', { id, offerId: alternative, revision: changed.revision, offerRevision: 2 })
    assert.equal((await view(b)).matches.find((m) => m.id === id)?.status, 'declined')
    assert.equal(await act(a, 'request', { id: x, targetId: y }), id)
    await assert.rejects(act(a, 'accept', { id, revision: changed.revision }), /offer changed/)
    const latest = (await view(b)).matches.find((m) => m.id === id)!
    assert.equal(latest.revision, 3)
    await act(a, 'accept', { id, revision: latest.revision })
    await act(b, 'message', { id, text: 'Sounds good' })
    await act(b, 'accept', { id, revision: latest.revision })
    assert.equal((await view(a)).matches.find((m) => m.id === id)?.status, 'confirmed')
  })
})
